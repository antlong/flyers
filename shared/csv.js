// Reads a spreadsheet export (CSV), such as the responses file from an online
// form, and turns it into rows for a reader block or a poll. All local.
export function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
const one = s => String(s || '').replace(/\s*\n\s*/g, ' ').replace(/\s*\|\s*/g, ', ').replace(/\s+/g, ' ').trim();
const isStamp = h => /time ?stamp|^date$|submitted|e-?mail/i.test(h);
// Reader submissions: the column with the longest answers is the text; a column
// named like "name" or "credit" signs it. Email addresses are never imported.
export function readerRows(text) {
  const rows = parseCSV(text); if (rows.length < 2) return { lines: [], textCol: '', nameCol: '' };
  const head = rows[0].map(one), data = rows.slice(1);
  const avg = j => data.reduce((n, r) => n + one(r[j]).length, 0) / data.length;
  let tj = -1; head.forEach((h, j) => { if (!isStamp(h) && (tj < 0 || avg(j) > avg(tj))) tj = j; });
  const nj = head.findIndex((h, j) => j !== tj && /name|credit|sign|who|byline|initial/i.test(h) && !/e-?mail/i.test(h));
  const ok = head.findIndex(h => /permission|consent|okay to print|ok to print|can we print/i.test(h));
  const lines = [], seen = new Set(); let refused = 0;
  for (const r of data) {
    const t = one(r[tj]); if (!t || seen.has(t.toLowerCase())) continue;
    if (ok >= 0 && /^(no|n|false|don'?t|do not)/i.test(one(r[ok]))) { refused++; continue; }
    seen.add(t.toLowerCase());
    lines.push(t + (nj >= 0 && one(r[nj]) ? ' | ' + one(r[nj]) : ''));
  }
  return { lines, textCol: head[tj] || '', nameCol: nj >= 0 ? head[nj] : '', refused };
}
// Poll results: counts the answers in the column that best matches the poll's
// own options, or failing that the column with the fewest distinct answers.
export function pollCounts(text, options = []) {
  const rows = parseCSV(text); if (rows.length < 2) return { lines: [], col: '', total: 0 };
  const head = rows[0].map(one), data = rows.slice(1);
  const want = options.map(o => one(o).toLowerCase()).filter(Boolean);
  let best = -1, score = -1;
  head.forEach((h, j) => {
    if (isStamp(h)) return;
    const vals = data.map(r => one(r[j]).toLowerCase()).filter(Boolean); if (!vals.length) return;
    const hits = want.length ? vals.filter(v => want.includes(v)).length / vals.length : 0;
    const distinct = new Set(vals).size;
    const s = want.length && hits > 0 ? 10 + hits : (distinct <= 12 && distinct < vals.length ? 1 / distinct : -1);
    if (s > score) { score = s; best = j; }
  });
  if (best < 0) return { lines: [], col: '', total: 0 };
  const count = new Map(), label = new Map();
  for (const o of options) { const k = one(o).toLowerCase(); if (k) { count.set(k, 0); label.set(k, one(o)); } }
  let total = 0;
  for (const r of data) { const v = one(r[best]); if (!v) continue; const k = v.toLowerCase(); count.set(k, (count.get(k) || 0) + 1); if (!label.has(k)) label.set(k, v); total++; }
  const lines = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => label.get(k) + ' | ' + n);
  return { lines, col: head[best], total };
}
