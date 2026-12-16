// Makes an exported PDF plain enough to print the same everywhere.
//
// The browser that draws the page stores every picture that had a greyscale
// filter on it as a colour image with a transparency mask beside it. The mask
// is solid, so nothing looks wrong on screen, but a page that carries masks is
// "transparent" as far as a printing program is concerned: Chrome, Edge and
// Acrobat then stop sending the page to the printer as it is and cut it into
// bitmap pieces instead, and the joins between the pieces print as fine white
// lines across pictures and large type.
//
// So every picture is rewritten here with its mask folded in (over white) and
// the mask removed, and a picture that is really grey is stored as grey, which
// also keeps colour ink out of it. Then the whole file is checked for anything
// else that counts as transparency. All on this computer.
import zlib from 'node:zlib';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFDict, PDFArray, PDFRef } from '@cantoo/pdf-lib';

const N = s => PDFName.of(s);
const num = (dict, key) => { const v = dict.lookup(N(key)); return v instanceof PDFNumber ? v.asNumber() : undefined; };
const nameOf = v => v instanceof PDFName ? v.decodeText() : undefined;

// The pixels of an image stream, when it is stored the simple way (8 bits, no predictor).
function pixels(stream, comps) {
  const d = stream.dict, filter = d.lookup(N('Filter'));
  if (num(d, 'BitsPerComponent') !== 8 || d.has(N('DecodeParms'))) return null;
  // A Decode entry that maps values to themselves changes nothing; any other one is left alone.
  const dec = d.lookup(N('Decode'));
  if (dec && !(dec instanceof PDFArray && dec.asArray().every((v, i) => v instanceof PDFNumber && v.asNumber() === i % 2))) return null;
  let raw;
  if (!filter) raw = Buffer.from(stream.contents);
  else if (nameOf(filter) === 'FlateDecode') { try { raw = zlib.inflateSync(Buffer.from(stream.contents)); } catch { return null; } }
  else return null;
  return raw.length === num(d, 'Width') * num(d, 'Height') * comps ? raw : null;
}
// Channels per pixel: plain grey or RGB, or the same described by a colour profile.
function comps(dict) {
  const cs = dict.lookup(N('ColorSpace'));
  const plain = { DeviceRGB: 3, DeviceGray: 1, CalRGB: 3, CalGray: 1 }[nameOf(cs)];
  if (plain) return plain;
  if (cs instanceof PDFArray && ['ICCBased', 'CalRGB', 'CalGray'].includes(nameOf(cs.lookup(0)))) {
    if (nameOf(cs.lookup(0)) !== 'ICCBased') return nameOf(cs.lookup(0)) === 'CalRGB' ? 3 : 1;
    const prof = cs.lookup(1), n = prof && prof.dict ? num(prof.dict, 'N') : 0;
    return n === 3 || n === 1 ? n : 0;
  }
  return 0;
}

export async function cleanPDF(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = pdf.context;
  const report = { images: 0, masksRemoved: 0, flattened: 0, toGrey: 0, issues: [] };
  const all = ctx.enumerateIndirectObjects();
  // The masks themselves are images too: they are dealt with through the picture that owns them.
  const masks = new Set(all.map(([, o]) => o instanceof PDFRawStream ? o.dict.get(N('SMask')) : null).filter(r => r instanceof PDFRef));
  for (const [ref, obj] of all) {
    if (masks.has(ref) || !(obj instanceof PDFRawStream) || nameOf(obj.dict.lookup(N('Subtype'))) !== 'Image') continue;
    const d = obj.dict;
    report.images++;
    if (!d.has(N('SMask')) && comps(d) !== 3) continue;
    const maskRef = d.get(N('SMask')), mask = maskRef ? ctx.lookup(maskRef) : null;
    const c = comps(d), w = num(d, 'Width'), h = num(d, 'Height');
    let px = c ? pixels(obj, c) : null, changed = false;
    if (mask instanceof PDFRawStream) {
      const a = comps(mask.dict) === 1 && num(mask.dict, 'Width') === w && num(mask.dict, 'Height') === h ? pixels(mask, 1) : null;
      const solid = a && a.every(v => v === 255);
      if (a && !solid && px) {
        const frame = frameOnly(a, w, h);
        if (frame) px = stretchToEdges(px, a, w, h, c, frame);
        else {
          // A picture with see-through areas of its own is set down on white, which is the paper it prints on.
          const out = Buffer.allocUnsafe(px.length);
          for (let i = 0, p = 0; i < a.length; i++) for (let k = 0; k < c; k++, p++) out[p] = Math.round((px[p] * a[i] + 255 * (255 - a[i])) / 255);
          px = out; report.onWhite = (report.onWhite || 0) + 1;
        }
        changed = true; report.flattened++;
      } else if (!solid) { report.issues.push(`a picture (${w} × ${h}) keeps a transparency mask that could not be folded in`); continue; }
      d.delete(N('SMask'));
      if (maskRef instanceof PDFRef) ctx.delete(maskRef);
      report.masksRemoved++;
    }
    // A picture whose red, green and blue are equal everywhere is a grey picture: stored as one, it prints in black ink alone.
    if (px && c === 3) {
      let grey = true;
      for (let i = 0; i < px.length; i += 3) if (px[i] !== px[i + 1] || px[i] !== px[i + 2]) { grey = false; break; }
      if (grey) {
        const g = Buffer.allocUnsafe(px.length / 3);
        for (let i = 0, p = 0; i < px.length; i += 3, p++) g[p] = px[i];
        px = g; changed = true; report.toGrey++;
        d.set(N('ColorSpace'), N('DeviceGray'));
      }
    }
    if (changed) {
      const packed = zlib.deflateSync(px, { level: 9 });
      d.set(N('Filter'), N('FlateDecode'));
      d.set(N('Length'), PDFNumber.of(packed.length));
      ctx.assign(ref, PDFRawStream.of(d, packed));
    }
  }
  report.issues.push(...transparencyIn(ctx));
  const out = await pdf.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
  return { bytes: Buffer.from(out), report };
}
// The browser draws a filtered picture on a slightly larger sheet, so its mask is one solid
// box with an empty frame a few pixels wide. Returns the box, or null if the picture has
// see-through areas anywhere else.
function frameOnly(a, w, h) {
  let top = 0, bottom = h - 1, left = 0, right = w - 1;
  const rowHas = y => { for (let x = 0; x < w; x++) if (a[y * w + x] > 127) return true; return false; };
  const colHas = x => { for (let y = 0; y < h; y++) if (a[y * w + x] > 127) return true; return false; };
  while (top < h && !rowHas(top)) top++;
  if (top === h) return null;
  while (!rowHas(bottom)) bottom--;
  while (!colHas(left)) left++;
  while (!colHas(right)) right--;
  const lim = Math.max(12, Math.round(Math.min(w, h) * 0.04));
  if (top > lim || h - 1 - bottom > lim || left > lim || w - 1 - right > lim) return null;
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) if (a[y * w + x] < 128) return null;
  return { top, bottom, left, right };
}
// The empty frame takes the colour of the picture's own edge, so no white (or black) hairline is left
// around it whatever it sits on. Inside the box the stored colour is the true colour and is kept.
function stretchToEdges(px, a, w, h, c, f) {
  const out = Buffer.from(px);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(f.bottom, Math.max(f.top, y));
    for (let x = 0; x < w; x++) {
      if (y >= f.top && y <= f.bottom && x >= f.left && x <= f.right) continue;
      const sx = Math.min(f.right, Math.max(f.left, x)), from = (sy * w + sx) * c, to = (y * w + x) * c;
      for (let k = 0; k < c; k++) out[to + k] = px[from + k];
    }
  }
  return out;
}
function isMaskOf(ctx, ref) {
  for (const [, o] of ctx.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.get(N('SMask')) === ref) return true;
  return false;
}

// Anything left in the file that a printing program treats as transparency.
function transparencyIn(ctx) {
  const found = new Set();
  const look = (dict, depth = 0) => {
    // Settings written straight into a page, not as separate objects, are read too.
    if (depth < 4) for (const [, v] of dict.entries()) { if (v instanceof PDFDict) look(v, depth + 1); else if (v instanceof PDFArray) for (const x of v.asArray()) if (x instanceof PDFDict) look(x, depth + 1); }
    if (dict.has(N('SMask')) && nameOf(dict.lookup(N('SMask'))) !== 'None') found.add('a transparency mask');
    if (dict.has(N('Mask')) && nameOf(dict.lookup(N('Subtype'))) === 'Image') found.add('a picture with a cut-out mask');
    const g = dict.lookup(N('Group'));
    if (g instanceof PDFDict && nameOf(g.lookup(N('S'))) === 'Transparency') found.add('a transparency group');
    for (const k of ['ca', 'CA']) { const v = dict.lookup(N(k)); if (v instanceof PDFNumber && v.asNumber() < 1) found.add('see-through ink (opacity under 100%)'); }
    const bm = dict.lookup(N('BM')), mode = bm instanceof PDFArray ? nameOf(bm.lookup(0)) : nameOf(bm);
    if (mode && mode !== 'Normal' && mode !== 'Compatible') found.add(`a blend mode (${mode})`);
  };
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    if (o instanceof PDFDict) look(o);
    else if (o && o.dict instanceof PDFDict) look(o.dict);
  }
  return [...found];
}

// A check with nothing changed: what a PDF holds that would not print cleanly.
export async function inspectPDF(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = pdf.context, images = [];
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream) || nameOf(o.dict.lookup(N('Subtype'))) !== 'Image' || isMaskOf(ctx, ref)) continue;
    images.push({ w: num(o.dict, 'Width'), h: num(o.dict, 'Height'), space: nameOf(o.dict.lookup(N('ColorSpace'))) || 'other', mask: o.dict.has(N('SMask')) });
  }
  return { pages: pdf.getPageCount(), images, issues: transparencyIn(ctx) };
}
