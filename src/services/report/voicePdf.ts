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
const SIDE = mm(18);
const BAND = mm(27);
const BOTTOM = HEIGHT - mm(24);

/** The letters of a text, in points, and the height of its lines. */
const SIZES = [18, 15, 12.5, 11];
const LINE = 1.8;

const INK = '#111827';
const SOFT = '#64748b';
const FONT = `'Rabar 013', Inter, system-ui, 'Segoe UI', Roboto, Arial, sans-serif`;

/** By the first letter that has a direction, as dir="auto" does. */
function isRtl(text: string): boolean {
  const found = /[A-Za-z\u00c0-\u024f\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.exec(text);
  return !found || found[0] >= '\u0590';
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

/** `x` is the edge the line starts from: the right one in Kurdish. */
function write(ctx: CanvasRenderingContext2D, text: string, y: number, rtl = isRtl(text)): void {
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(text, rtl ? WIDTH - SIDE : SIDE, y);
}

/** The red band, the meeting, the day and the foot. Gives back where the text may start. */
function drawFrame(ctx: CanvasRenderingContext2D, meeting: string, text: VoicePoint, page: string): number {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = BRAND.red;
  ctx.fillRect(0, 0, WIDTH, BAND);
  ctx.fillStyle = '#fff';
  const scale = mm(11) / VIO_LETTERS.height;
  ctx.save();
  ctx.translate(SIDE, (BAND - mm(11)) / 2);
  ctx.scale(scale, scale);
  ctx.fill(new Path2D(VIO_LETTERS.path), 'evenodd');
  ctx.restore();
  ctx.font = `600 ${pt(15)}px ${FONT}`;
  write(ctx, 'بۆچوونی کارمەندان', BAND / 2 + pt(5), true);

  let y = BAND + mm(15);
  ctx.fillStyle = INK;
  ctx.font = `600 ${pt(17)}px ${FONT}`;
  const rtl = isRtl(meeting);
  for (const line of wrap(ctx, meeting, WIDTH - 2 * SIDE)) {
    write(ctx, line, y, rtl);
    y += pt(25);
  }
  ctx.fillStyle = SOFT;
  ctx.font = `400 ${pt(10.5)}px ${FONT}`;
  write(ctx, [format(parseISO(text.day), 'dd/MM/yyyy'), text.kind && KIND_LABEL[text.kind].ku].filter(Boolean).join('  ·  '), y, rtl);
  y += mm(6);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(SIDE, y, WIDTH - 2 * SIDE, 2);

  ctx.fillRect(SIDE, HEIGHT - mm(17), WIDTH - 2 * SIDE, 2);
  ctx.fillStyle = SOFT;
  ctx.font = `400 ${pt(9.5)}px ${FONT}`;
  write(ctx, 'بێ ناو نووسراوە', HEIGHT - mm(10), true);
  write(ctx, page, HEIGHT - mm(10), false);
  return y + mm(14);
}

async function picture(canvas: HTMLCanvasElement): Promise<PdfPage> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error('The PDF could not be made on this device.');
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** Makes the file and hands it over. One text or many: each starts its own page. */
export async function exportVoicePdf(meeting: string, texts: VoicePoint[]): Promise<void> {
  await Promise.race([document.fonts.load(`40px 'Rabar 013'`, 'پ'), new Promise((done) => setTimeout(done, 3000))]).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('The PDF could not be made on this device.');

  // First the lines of every page, so each page can say how many there are.
  const pages: { text: VoicePoint; size: number; lines: { text: string; rtl: boolean }[] }[] = [];
  for (const text of texts) {
    const top = drawFrame(ctx, meeting, text, '');
    // The largest letters that keep it on one page; only a text too long for
    // the smallest goes on to a second.
    for (const points of SIZES) {
      const size = pt(points);
      const room = Math.floor((BOTTOM - top) / (size * LINE)) + 1;
      ctx.font = `400 ${size}px ${FONT}`;
      const lines = text.body.split('\n').flatMap((p) => wrap(ctx, p, WIDTH - 2 * SIDE).map((line) => ({ text: line, rtl: isRtl(p) })));
      if (lines.length > room && points !== SIZES[SIZES.length - 1]) continue;
      for (let at = 0; at < lines.length; at += room) pages.push({ text, size, lines: lines.slice(at, at + room) });
      break;
    }
  }

  const drawn: PdfPage[] = [];
  for (const [i, page] of pages.entries()) {
    let y = drawFrame(ctx, meeting, page.text, `${i + 1} / ${pages.length}`);
    ctx.fillStyle = INK;
    ctx.font = `400 ${page.size}px ${FONT}`;
    for (const line of page.lines) {
      write(ctx, line.text, y, line.rtl);
      y += page.size * LINE;
    }
    drawn.push(await picture(canvas));
  }

  // Characters no phone or computer takes in the name of a file.
  const name = `Vio - ${meeting.replace(/[\\/:*?"<>|\n]+/g, ' ').trim()}`;
  await saveFile(pdfFromPages(drawn, name), `${name}.pdf`);
}
