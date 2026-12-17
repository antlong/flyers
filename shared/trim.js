// Cutting a story to length. The text is broken into the units an editor cuts
// by: sentences inside paragraphs, and whole lines for subheads (## ), pull
// quotes (> ) and pictures (!! ). Cutting only ever removes units; the words
// that stay are exactly the words that were written.
const ABBR = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|No|Vol|Rev|Gen|Col|Lt|Sgt|Capt|Inc|Ltd|Co|Corp|Ave|Blvd|Rd|approx|ca|est|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)|\b[A-Z]|\b(?:[a-z]\.){1,3}[a-z]|\b(?:a|p)\.m|\be\.g|\bi\.e)\.$/;
export const wordCount = s => (String(s || '').trim().match(/\S+/g) || []).length;
export function sentences(par) {
  const out = []; let from = 0;
  const re = /[.!?…]+["'”’)\]]*\s+(?=["'“‘(\[]?[A-Z0-9])/g;
  for (let m; (m = re.exec(par));) {
    const end = m.index + m[0].length, piece = par.slice(from, end).trim();
    if (m[0].trim().startsWith('.') && ABBR.test(par.slice(from, m.index + 1))) continue;   // "Dr. Seward", "4 p.m. Friday"
    // A sentence that ends inside an open quotation is not a place to cut.
    const open = (par.slice(from, end).match(/[“"]/g) || []).length, close = (par.slice(from, end).match(/[”"]/g) || []).length;
    if (/“/.test(piece) && (piece.match(/“/g) || []).length > (piece.match(/”/g) || []).length) continue;
    if (!/[“”]/.test(piece) && open % 2 === 1 && close === open) continue;
    if (piece) out.push(piece);
    from = end;
  }
  const last = par.slice(from).trim(); if (last) out.push(last);
  return out;
}
// -> [{ id, p, kind: 'text' | 'sub' | 'pull' | 'pic' | 'q', text, words }]
export function units(body) {
  const out = []; let p = 0;
  for (const par of String(body || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const t = par.trim(); if (!t) continue;
    const kind = /^##\s/.test(t) ? 'sub' : /^>\s?/.test(t) ? 'pull' : /^!!\s?/.test(t) ? 'pic' : null;
    const list = kind ? [t] : sentences(t.replace(/\s*\n\s*/g, ' '));
    list.forEach((text, i) => out.push({ id: out.length, p, i, kind: kind || (i === 0 && /^Q:\s/.test(text) ? 'q' : 'text'), text, words: kind === 'pic' ? 0 : wordCount(text.replace(/^(##|>)\s?/, '')) }));
    p++;
  }
  return out;
}
export const wordsLeft = (us, cut) => us.reduce((n, u) => n + (cut.has(u.id) ? 0 : u.words), 0);
// The story with the cut units taken out. A subhead left with nothing under it goes too.
export function rebuild(us, cut) {
  const pars = new Map();
  for (const u of us) if (!cut.has(u.id)) { if (!pars.has(u.p)) pars.set(u.p, { kind: u.kind, s: [] }); pars.get(u.p).s.push(u.text); }
  const list = [...pars.values()].filter((par, i, all) => par.kind !== 'sub' || (all[i + 1] && all[i + 1].kind !== 'sub'));
  return list.map(par => par.s.join(' ')).join('\n\n');
}
// The oldest rule in the trade: a news story is cut from the bottom. Whole paragraphs go, last first; the opening always stays.
export function cutFromEnd(us, target, cut = new Set()) {
  const next = new Set(cut), last = Math.max(0, ...us.map(u => u.p));
  for (let p = last; p > 0 && wordsLeft(us, next) > target; p--) for (const u of us) if (u.p === p) next.add(u.id);
  return next;
}
