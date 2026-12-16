// Booklet imposition: turns the pages of an issue into fold-and-staple
// sheets. Two pages go side by side on a sheet twice as wide (Letter pages on
// Tabloid, half-letter pages on Letter), ordered so that the stack, folded
// down the middle, reads 1, 2, 3… Pages stay at their true size, so type and
// QR codes print exactly as designed. All done on this computer.
import { PDFDocument } from '@cantoo/pdf-lib';

// For P pages (a multiple of four) on P/4 sheets, sheet s (from 0) carries:
//   front:  P - 2s  |  2s + 1        back:  2s + 2  |  P - 2s - 1
// Print double-sided, flipping on the SHORT edge.
export function bookletOrder(count) {
  const P = Math.max(4, Math.ceil(count / 4) * 4), out = [];
  for (let s = 0; s < P / 4; s++) out.push([P - 2 * s, 2 * s + 1], [2 * s + 2, P - 2 * s - 1]);
  return { pages: P, sides: out };   // 1-based page numbers; numbers above `count` are blank
}

export async function imposeBooklet(pdfBytes) {
  const src = await PDFDocument.load(pdfBytes);
  const n = src.getPageCount();
  const { width: w, height: h } = src.getPage(0).getSize();
  const out = await PDFDocument.create();
  const embedded = await out.embedPdf(src, [...Array(n).keys()]);
  const { pages, sides } = bookletOrder(n);
  for (const [left, right] of sides) {
    const sheet = out.addPage([w * 2, h]);
    if (left <= n) sheet.drawPage(embedded[left - 1], { x: 0, y: 0, width: w, height: h });
    if (right <= n) sheet.drawPage(embedded[right - 1], { x: w, y: 0, width: w, height: h });
  }
  out.setTitle((src.getTitle() || 'Flyer') + ' (booklet)');
  return { bytes: Buffer.from(await out.save()), sheets: pages / 4, blanks: pages - n };
}
