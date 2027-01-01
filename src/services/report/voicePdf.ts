import { format, parseISO } from 'date-fns';
import { BRAND } from '@/brand';
import { KIND_LABEL } from '@/components/voice/kinds';
import { VIO_LETTERS } from '@/services/pos/logo';
import type { VoicePoint } from '@/services/voice/store';
import { pdfFromPages, saveFile, type PdfPage } from './pdfFile';

/**
 * What the employees wrote, as a PDF: every text on a page of its own. The
 * pages are drawn on a canvas, because the browser itself then joins the
 * Kurdish letters and lays them from right to left.
 */

/** 200 dots an inch: sharp on paper, and small enough to send. */
const DOT = 200 / 25.4;
const mm = (n: number) => Math.round(n * DOT);
const pt = (n: number) => (n * 200) / 72;

const WIDTH = mm(210);
const HEIGHT = mm(297);
/** From the paper to the red header's words and to the sheet with the text. */
const SIDE = mm(16);
/** From the edge of the sheet to the text on it. */
const PAD = mm(12);
const SHEET_END = HEIGHT - mm(23);

/**
 * The letters of a text, in points, and the most lines they are used for: a
 * short text stands large, a longer one in a size that reads well on paper. A
 * text too long for one page keeps the reading size and takes a second page;
 * it is never made small to fit.
 */
const SIZES = [
  [26, 4],
  [20, 8],
  [17, Infinity],
  [15, Infinity],
  [14, Infinity],
] as const;
const READING = 15;
const LINE = 1.8;
/** The quotation mark over the text, and the air under it. */
const MARK = mm(13);
const MARK_GAP = mm(6);

const INK = '#111827';
const SOFT = '#64748b';
const FONT = `'Vio Kurdish Soft', Inter, system-ui, 'Segoe UI', Roboto, Arial, sans-serif`;

/** The speech bubble of the card in the app, and a quotation mark, both 24 wide. */
const BUBBLE = 'M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM8 9h8M8 13h5';
const QUOTE = 'M5 17h3l2-4V7H4v6h3zm9 0h3l2-4V7h-6v6h3z';

/** By the first letter that has a direction, as dir="auto" does. */
function isRtl(text: string): boolean {
  const found = /[A-Za-z\u00c0-\u024f\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.exec(text);
  return !found || found[0] >= '\u0590';
}

interface Line {
  text: string;
  rtl: boolean;
  /** The last line of a paragraph keeps its own length; the others fill the width. */
  last: boolean;
}

/** Cuts one paragraph into lines; a word wider than the page is cut too. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (ctx.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const letter of word) {
      if (line && ctx.measureText(line + letter).width > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  return [...lines, line];
}

/** Titles in semi-bold, all else in regular: both are real weights, also in Kurdish. */
function letters(ctx: CanvasRenderingContext2D, points: number, strong = false): void {
  ctx.font = `${strong ? 600 : 400} ${pt(points)}px ${FONT}`;
}

/** Writes from the side the text starts on, `inset` from the edge of the paper. */
function write(ctx: CanvasRenderingContext2D, text: string, y: number, inset: number, rtl = isRtl(text)): void {
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(text, rtl ? WIDTH - inset : inset, y);
}

/** A word of digits and signs only: it has no direction of its own. */
const NUMBER = /^[^A-Za-z\u00c0-\u024f\u0590-\u08ff]*\d[^A-Za-z\u00c0-\u024f\u0590-\u08ff]*$/;

/**
 * The words of a line, but words of the other direction stay together with the
 * numbers after them: "VO 2201" in a Kurdish line is read from the left, and
 * only the browser itself lays such a piece out right.
 */
function pieces(text: string, rtl: boolean): string[] {
  const out: string[] = [];
  let foreign = false;
  for (const word of text.split(' ')) {
    const number = NUMBER.test(word);
    const other = /[A-Za-z\u00c0-\u024f\u0590-\u08ff]/.test(word) && isRtl(word) !== rtl;
    if (foreign && (other || number)) out[out.length - 1] += ` ${word}`;
    else {
      out.push(word);
      foreign = other;
    }
  }
  return out;
}

/** Writes a line from edge to edge, so both sides of the text are straight. */
function writeLine(ctx: CanvasRenderingContext2D, line: Line, y: number, inset: number): void {
  const parts = line.last ? [] : pieces(line.text, line.rtl);
  const widths = parts.map((part) => ctx.measureText(part).width);
  const width = WIDTH - 2 * inset;
  const gap = (width - widths.reduce((sum, w) => sum + w, 0)) / (parts.length - 1);
  // A line with few words, before a very long one, would get holes in it.
  if (parts.length < 3 || gap > 3.2 * ctx.measureText(' ').width) {
    write(ctx, line.text, y, inset, line.rtl);
    return;
  }
  let at = inset;
  parts.forEach((part, i) => {
    write(ctx, part, y, at, line.rtl);
    at += widths[i] + gap;
  });
}

/** A drawing that is 24 wide, at `x`, `y` and `size` wide. */
function draw(ctx: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, how: 'fill' | 'stroke'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx[how](new Path2D(path));
  ctx.restore();
}

interface Header {
  lines: string[];
  points: number;
  /** Where the red ends. */
  end: number;
}

/** A long name takes more lines in smaller letters, and the red grows with it. */
function measureHeader(ctx: CanvasRenderingContext2D, meeting: string): Header {
  const fit = (points: number) => {
    letters(ctx, points, true);
    return wrap(ctx, meeting, WIDTH - 2 * SIDE);
  };
  let points = 30;
  let lines = fit(points);
  if (lines.length > 1) {
    points = 22;
    lines = fit(points);
  }
  return { lines, points, end: mm(48) + lines.length * pt(points * 1.45) };
}

/** The red header with the meeting and the day, the sheet for the text, and the foot. */
function drawFrame(ctx: CanvasRenderingContext2D, meeting: string, header: Header, text: VoicePoint, page: string, part: string): void {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = 'alphabetic';
  const rtl = isRtl(meeting);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDTH, header.end);
  ctx.clip();
  const red = ctx.createLinearGradient(0, 0, 0, header.end);
  red.addColorStop(0, '#b73235');
  red.addColorStop(1, '#92211f');
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, WIDTH, header.end);
  // On the side the name does not start from, as on the card in the app.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  draw(ctx, BUBBLE, rtl ? -mm(9) : WIDTH - mm(51), header.end - mm(50), mm(60), 'stroke');
  ctx.restore();

  ctx.fillStyle = '#fff';
  const scale = mm(12) / VIO_LETTERS.height;
  ctx.save();
  ctx.translate(SIDE, mm(12));
  ctx.scale(scale, scale);
  ctx.fill(new Path2D(VIO_LETTERS.path), 'evenodd');
  ctx.restore();
  const label = 'بۆچوونی کارمەندان';
  letters(ctx, 15, true);
  write(ctx, label, mm(18) + pt(5), SIDE, true);

  let y = mm(30) + pt(header.points * 1.05);
  letters(ctx, header.points, true);
  for (const line of header.lines) {
    write(ctx, line, y, SIDE, rtl);
    y += pt(header.points * 1.45);
  }
  const day = [format(parseISO(text.day), 'dd/MM/yyyy'), text.kind && KIND_LABEL[text.kind].ku].filter(Boolean).join('  ·  ');
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  letters(ctx, 14);
  write(ctx, day, header.end - mm(10), SIDE, rtl);

  const top = header.end + mm(9);
  const corner = mm(5);
  ctx.beginPath();
  ctx.moveTo(SIDE + corner, top);
  ctx.arcTo(WIDTH - SIDE, top, WIDTH - SIDE, SHEET_END, corner);
  ctx.arcTo(WIDTH - SIDE, SHEET_END, SIDE, SHEET_END, corner);
  ctx.arcTo(SIDE, SHEET_END, SIDE, top, corner);
  ctx.arcTo(SIDE, top, WIDTH - SIDE, top, corner);
  ctx.closePath();
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = SOFT;
  const foot = ['بەبێ ناو نووسراوە', part].filter(Boolean).join('  ·  ');
  letters(ctx, 12);
  write(ctx, foot, HEIGHT - mm(11), SIDE, true);
  write(ctx, page, HEIGHT - mm(11), SIDE, false);
}

async function picture(canvas: HTMLCanvasElement): Promise<PdfPage> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!blob) throw new Error('The PDF could not be made on this device.');
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** Makes the file and hands it over. One text or many: each starts its own page. */
export async function exportVoicePdf(meeting: string, texts: VoicePoint[]): Promise<void> {
  const fonts = [400, 600].map((weight) => document.fonts.load(`${weight} 40px 'Vio Kurdish Soft'`, 'پ'));
  await Promise.race([Promise.all(fonts), new Promise((done) => setTimeout(done, 3000))]).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('The PDF could not be made on this device.');

  const header = measureHeader(ctx, meeting);
  const top = header.end + mm(9) + PAD;
  // The mark's drawing ends halfway down its box: the words start from there.
  const mark = MARK / 2 + MARK_GAP;
  const space = SHEET_END - PAD - top - mark;
  const inset = SIDE + PAD;

  // First the lines of every page, so each page can say how many there are.
  const pages: { text: VoicePoint; points: number; centred: boolean; part: number; parts: number; lines: Line[] }[] = [];
  for (const text of texts) {
    const paragraphs = text.body.trim().split('\n');
    const cut = (points: number): Line[] => {
      letters(ctx, points);
      return paragraphs.flatMap((p) =>
        wrap(ctx, p, WIDTH - 2 * inset).map((line, i, all) => ({ text: line, rtl: isRtl(p), last: i === all.length - 1 })),
      );
    };
    const roomFor = (points: number, height: number) => Math.floor(height / pt(points * LINE));
    const fits = SIZES.find(([points, most]) => cut(points).length <= Math.min(most, roomFor(points, space)));
    const points = fits ? fits[0] : READING;
    const lines = cut(points);
    // A sentence or two stands in the middle, like a quotation. More than
    // that, or a list, is easier to read from its own side and from the top.
    const centred = paragraphs.length === 1 && lines.length <= 4;
    const sheets: Line[][] = [lines.slice(0, roomFor(points, space))];
    // Only the first page has the mark: the next ones have its room for lines.
    const more = roomFor(points, space + mark);
    for (let at = sheets[0].length; at < lines.length; at += more) sheets.push(lines.slice(at, at + more));
    sheets.forEach((sheet, i) => pages.push({ text, points, centred, part: i + 1, parts: sheets.length, lines: sheet }));
  }

  const drawn: PdfPage[] = [];
  for (const [i, page] of pages.entries()) {
    const part = page.parts > 1 ? `بەشی ${page.part} لە ${page.parts}` : '';
    drawFrame(ctx, meeting, header, page.text, `${i + 1} / ${pages.length}`, part);
    const line = pt(page.points * LINE);
    // A little over the middle, where the eye expects it.
    let y = page.centred ? top + (space - page.lines.length * line) * 0.42 : top;
    if (page.part === 1) {
      // The drawing keeps 4 of its 24 free at each side and 7 above it.
      const air = MARK / 6;
      const x = page.centred ? (WIDTH - MARK) / 2 : page.lines[0].rtl ? WIDTH - inset - MARK + air : inset - air;
      ctx.fillStyle = BRAND.red;
      draw(ctx, QUOTE, x, y - (MARK * 7) / 24, MARK, 'fill');
      y += mark;
    }
    y += pt(page.points * 1.1);

    ctx.fillStyle = INK;
    letters(ctx, page.points);
    for (const words of page.lines) {
      if (page.centred) {
        ctx.direction = words.rtl ? 'rtl' : 'ltr';
        ctx.textAlign = 'center';
        ctx.fillText(words.text, WIDTH / 2, y);
      } else writeLine(ctx, words, y, inset);
      y += line;
    }
    drawn.push(await picture(canvas));
  }

  // Characters no phone or computer takes in the name of a file.
  const name = `Vio - ${meeting.replace(/[\\/:*?"<>|\n]+/g, ' ').trim()}`;
  await saveFile(pdfFromPages(drawn, name), `${name}.pdf`);
}
