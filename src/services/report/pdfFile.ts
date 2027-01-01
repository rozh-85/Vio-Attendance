/** A real PDF file, made here with no print window, and handed to the person. */

/** One finished page: a JPEG picture of it, and its size in pixels. */
export interface PdfPage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

/** A4 in points. */
const A4 = [595.28, 841.89] as const;

/** UTF-16, so a Kurdish title reads right in every PDF viewer. */
const pdfText = (value: string): string =>
  `<FEFF${[...Array(value.length).keys()].map((i) => value.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

export function pdfFromPages(pages: PdfPage[], title: string): Blob {
  const ascii = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? ascii.encode(data) : data;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (n: number, ...body: (string | Uint8Array)[]) => {
    offsets[n] = size;
    put(`${n} 0 obj\n`);
    body.forEach(put);
    put('\nendobj\n');
  };

  // 1 catalog, 2 page tree, 3 title; then the page, its drawing and its picture.
  const first = (i: number) => 4 + i * 3;
  put('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(' ')}] >>`);
  object(3, `<< /Title ${pdfText(title)} /Producer (Vio) >>`);
  pages.forEach((page, i) => {
    const n = first(i);
    const draw = `q ${A4[0]} 0 0 ${A4[1]} 0 0 cm /P Do Q`;
    object(
      n,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Contents ${n + 1} 0 R /Resources << /XObject << /P ${n + 2} 0 R >> >> >>`,
    );
    object(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(
      n + 2,
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      '\nendstream',
    );
  });
  const table = size;
  const total = first(pages.length);
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n += 1) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/**
 * On a phone or tablet the share sheet (save to Files, WhatsApp, print), which
 * also works in the app on the Home Screen; on a computer a download.
 */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      // Closed without choosing. Anything else (it took too long): download it.
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
