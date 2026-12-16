// Turns pasted text into a laid-out feature without any AI: finds the
// headline, subheads and photo captions, picks pull quotes from words that
// are already in the piece, and splits the text between the two sides.
//
// Body syntax (one paragraph per blank-line block):
//   ## Subhead      > Pull quote      !! Caption | /picture/url      Q: question
const count = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const CAPTION = /\bphotograph(ed|s)? by\b|\bphotos?( credit| courtesy)?\s*(:|by)\s|\bcourtesy of\b|^(photo|image|pictured)\b/i;
const SPECIAL = /^(## |> |!! |Q: )/;
const paras = body => String(body || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

export function parsePhoto(p) {
  const s = String(p).replace(/^!! ?/, '');
  const i = s.lastIndexOf(' | ');
  return i < 0 ? { caption: s.trim(), url: '' } : { caption: s.slice(0, i).trim(), url: s.slice(i + 3).trim() };
}
export const photoLine = (caption, url) => { const c = String(caption || '').replace(/\s*\|\s*/g, ', ').trim(); return '!! ' + (c || (url ? '' : 'Picture')) + (url ? ' | ' + url : ''); };
export const photos = body => paras(body).map((p, index) => p.startsWith('!! ') ? { ...parsePhoto(p), index } : null).filter(Boolean);
export function setPhoto(body, index, url) {
  return paras(body).map((p, i) => i === index && p.startsWith('!! ') ? photoLine(parsePhoto(p).caption, url) : p).join('\n\n');
}
export const setCaption = (body, index, caption) => paras(body).map((p, i) => i === index && p.startsWith('!! ') ? photoLine(caption, parsePhoto(p).url) : p).join('\n\n');
export const removePhoto = (body, index) => paras(body).filter((p, i) => !(i === index && p.startsWith('!! '))).join('\n\n');
// Moves a picture one paragraph earlier (-1) or later (+1).
export function movePhoto(body, index, dir) {
  const ps = paras(body), j = index + dir;
  if (!ps[index]?.startsWith('!! ') || j < 0 || j >= ps.length) return body;
  [ps[index], ps[j]] = [ps[j], ps[index]];
  return ps.join('\n\n');
}
// Puts a new picture after the paragraph that holds character position `pos`
// (or about a third of the way in when no position is given).
export function insertPhoto(body, url, caption = '', pos = null) {
  const ps = paras(body);
  let at;
  if (pos == null) at = Math.min(ps.length, Math.max(1, Math.round(ps.length / 3)));
  else { const before = paras(String(body || '').slice(0, pos)).length; at = Math.min(ps.length, Math.max(before, 0)); }
  ps.splice(at, 0, photoLine(caption, url));
  return { body: ps.join('\n\n'), index: at };
}
// Words of running text. Subheads, pull quotes and pictures do not count.
export const bodyWords = body => paras(body).reduce((n, p) => n + (SPECIAL.test(p) && !p.startsWith('Q: ') ? 0 : count(p)), 0);

// A pull quote must be words already in the article. Prefer something a
// person said, short enough to set large, spread through the piece.
function pickPulls(list, want) {
  const ps = list.map((x, i) => ({ ...x, i })).filter(x => x.kind === 'p');
  const found = [];
  ps.forEach((p, n) => {
    for (const m of p.text.matchAll(/[“"]([^”"]{30,190})[”"]/g)) {
      const q = m[1].trim().replace(/,$/, ''), w = count(q);
      if (w < 8 || w > 26 || q.includes('[')) continue;
      found.push({ text: q, at: p.i, n, pos: n / Math.max(1, ps.length - 1), done: /[.!?]$/.test(q) });
    }
  });
  const out = [];
  for (let k = 0; k < want; k++) {
    const target = (k + 1) / (want + 1);
    const best = found.filter(f => !out.some(o => Math.abs(o.n - f.n) < 3))
      .sort((a, b) => (Math.abs(a.pos - target) - (a.done ? 0.1 : 0)) - (Math.abs(b.pos - target) - (b.done ? 0.1 : 0)))[0];
    if (best) out.push(best);
  }
  return out;
}

export function parseArticle(raw, { pulls = true, pictures = {}, asText = {}, skip = {} } = {}) {
  const text = String(raw || '').replace(/\r\n?/g, '\n').replace(/ /g, ' ');
  const full = text.split('\n').map(l => l.trim()).filter(Boolean);
  const longest = full.reduce((n, l) => Math.max(n, l.length), 0);
  // Text wrapped by hand in an editor: join the lines inside each blank-line block.
  const chunks = /\S\n\s*\n\s*\S/.test(text) && longest <= 100 && full.length > 6
    ? text.split(/\n\s*\n/).map(p => p.split('\n').map(s => s.trim()).filter(Boolean).join(' ')).filter(Boolean)
    : full;
  let headline = '', byline = '';
  const list = [];
  chunks.forEach((p, i) => {
    if (p.startsWith('!! ')) { const ph = parsePhoto(p); if (skip[ph.caption]) return; return list.push({ kind: 'photo', text: ph.caption, url: ph.url }); }
    if (/^#{1,3} /.test(p)) return list.push({ kind: 'sub', text: p.replace(/^#+ /, '') });
    if (p.startsWith('> ')) return list.push({ kind: 'pull', text: p.slice(2) });
    const w = count(p);
    if (!byline && list.length < 2 && w <= 8 && /^by\s+\S/i.test(p)) { byline = p; return; }
    if (w <= 40 && CAPTION.test(p) && !asText[p]) { if (skip[p]) return; return list.push({ kind: 'photo', text: p, url: '' }); }
    if (w <= 10 && !/[.!?:;,”"…]$/.test(p)) {
      if (i === 0) { headline = p; return; }
      return list.push({ kind: 'sub', text: p });
    }
    list.push({ kind: 'p', text: p });
  });
  const words = list.filter(x => x.kind === 'p').reduce((n, x) => n + count(x.text), 0);
  const want = !pulls || list.some(x => x.kind === 'pull') ? 0 : words > 900 ? 2 : words > 250 ? 1 : 0;
  // Each pull quote goes a paragraph ahead of where its words appear.
  const before = {};
  const pIdx = list.map((x, i) => i).filter(i => list[i].kind === 'p');
  for (const q of pickPulls(list, want)) { const k = pIdx.indexOf(q.at); const spot = pIdx[Math.max(1, k - 1)]; if (spot !== undefined) before[spot] = q.text; }
  const out = [];
  list.forEach((x, i) => {
    if (before[i]) out.push('> “' + before[i] + '”');
    if (x.kind === 'p') out.push(x.text);
    else if (x.kind === 'sub') out.push('## ' + x.text);
    else if (x.kind === 'pull') out.push('> ' + x.text);
    else out.push(photoLine(x.text, pictures[x.text] || x.url || ''));
  });
  return { headline, byline, body: out.join('\n\n'), words, captions: list.filter(x => x.kind === 'photo').map(x => x.text) };
}

// ---- automatic pull quote ----
// A long feature with no pull quote gets one chosen for it: a complete
// sentence someone actually said, from the middle of the piece, short enough
// to read at a glance. It is shown on the page only; the text is not changed,
// and adding a pull quote by hand replaces it.
const QUOTED = /[“"]([^“”"]{30,170}?[.!?])[”"]/g;
export function pickPull(body) {
  const ps = paras(body);
  if (ps.some(p => p.startsWith('> '))) return null;
  const total = ps.reduce((n, p) => n + (SPECIAL.test(p) ? 0 : count(p)), 0);
  if (total < 420) return null;
  let seen = 0, best = null;
  ps.forEach((p, i) => {
    const w = SPECIAL.test(p) ? 0 : count(p);
    const at = (seen + w / 2) / total; seen += w;
    if (SPECIAL.test(p) || at < 0.22 || at > 0.8) return;
    for (const m of p.matchAll(QUOTED)) {
      const q = m[1].trim(), n = count(q);
      if (n < 7 || n > 24 || /[,;:]$/.test(q) || !/^[A-Z“"‘'I]/.test(q)) continue;
      // Best: 9 to 16 words, near the middle, with something concrete in it.
      const score = (n >= 9 && n <= 16 ? 2 : 0) + (1 - Math.abs(at - 0.45)) + (/\d|never|always|every|nobody|first|last|only/i.test(q) ? 0.5 : 0);
      if (!best || score > best.score) best = { text: q, index: i, score };
    }
  });
  return best;
}
export function withAutoPull(body) {
  const pick = pickPull(body);
  if (!pick) return body;
  const ps = paras(body);
  // Set it a paragraph ahead of where it is said, between two paragraphs of running text.
  const plain = i => ps[i] !== undefined && !SPECIAL.test(ps[i]);
  const at = [pick.index - 1, pick.index, pick.index + 1].find(c => c >= 1 && plain(c - 1) && (plain(c) || c === ps.length));
  if (at === undefined) return body;
  ps.splice(at, 0, '> “' + pick.text + '”');
  return ps.join('\n\n');
}

// A long feature in page-sized parts: `split` words on its first page, then
// each count in `more` on the pages after, and whatever is left on the last.
export function featureParts(body, split, more = []) {
  const out = []; let rest = String(body || ''), cont = false;
  for (const n of [split, ...(more || [])].filter(n => n > 0)) {
    const sp = splitBody(rest, n);
    if (!sp.rest) break;
    out.push({ text: sp.first, cut: sp.cut, cont });
    cont = sp.cut; rest = sp.rest;
  }
  out.push({ text: rest, cut: false, cont });
  return out;
}

// Splits the body after about n words of running text. The break prefers the
// end of a sentence and never strands a subhead at the foot of side one.
export function splitBody(body, n) {
  const ps = paras(body);
  const first = [];
  let used = 0, i = 0, cut = false;
  for (; i < ps.length; i++) {
    const p = ps[i];
    const w = SPECIAL.test(p) && !p.startsWith('Q: ') ? 0 : count(p);
    if (used + w <= n) { first.push(p); used += w; continue; }
    const room = n - used;
    if (p.startsWith('Q: ') || room < 8 || w - room < 8) break;
    const tokens = p.split(/\s+/);
    let k = room;
    for (let j = room; j > Math.max(8, room - 14); j--) if (/[.!?…]["”’)]*$/.test(tokens[j - 1])) { k = j; break; }
    first.push(tokens.slice(0, k).join(' '));
    ps[i] = tokens.slice(k).join(' ');
    cut = !/[.!?…]["”’)]*$/.test(tokens[k - 1]);
    break;
  }
  while (first.length && /^(## |Q: )/.test(first[first.length - 1])) { ps[--i] = first.pop(); cut = false; }
  const rest = ps.slice(i);
  return { first: first.join('\n\n'), rest: rest.join('\n\n'), cut };
}
