// Typography helpers. Used while typing, on paste and by the Tidy button.
// Pure text in, text out: nothing here calls a service.

// Curly quotes, real dashes and ellipses. Safe to run on the text before the
// caret while someone types, because every rule only looks backwards.
export function smarten(s) {
  return String(s ?? '').split('\n').map(line => line.startsWith('!! ') || /^https?:\/\//.test(line.trim()) ? line : line
    .replace(/(^|[\s([{“‘—–/-])"/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s([{“‘—–/-])'(?=\d\ds\b)/g, '$1’')          // ’70s
    .replace(/(^|[\s([{“‘—–/-])'/g, '$1‘').replace(/'/g, '’')
    .replace(/(^|[^-])---?(?!-)/g, '$1—')
    .replace(/\.\.\./g, '…')).join('\n');
}

// A full clean-up of a field: smart punctuation plus stray spaces and blank lines.
export function tidy(s, { paragraphs = true } = {}) {
  let t = smarten(String(s ?? '').replace(/\r\n?/g, '\n').replace(/[   ]/g, ' ').replace(/\t/g, ' '));
  t = t.split('\n').map(l => l.startsWith('!! ') ? l.trim() : l.replace(/ {2,}/g, ' ').replace(/ +([,.;:!?”’)\]])/g, '$1').replace(/([“‘(\[]) +/g, '$1').replace(/ *— */g, '—').replace(/(\d) ?- ?(\d)/g, '$1–$2').trim()).join('\n');
  t = paragraphs ? t.replace(/\n{3,}/g, '\n\n') : t.replace(/\n{2,}/g, '\n');
  return t.trim();
}

// Wrap or unwrap the selected text with a marker such as * or **.
export function toggleWrap(value, start, end, mark) {
  const sel = value.slice(start, end), m = mark.length;
  if (value.slice(start - m, start) === mark && value.slice(end, end + m) === mark)
    return { value: value.slice(0, start - m) + sel + value.slice(end + m), start: start - m, end: end - m };
  if (sel.startsWith(mark) && sel.endsWith(mark) && sel.length >= 2 * m)
    return { value: value.slice(0, start) + sel.slice(m, -m) + value.slice(end), start, end: end - 2 * m };
  if (!sel) return { value: value.slice(0, start) + mark + mark + value.slice(end), start: start + m, end: start + m };
  const lead = sel.match(/^\s*/)[0].length, trail = sel.match(/\s*$/)[0].length;
  const core = sel.slice(lead, sel.length - trail);
  return { value: value.slice(0, start) + sel.slice(0, lead) + mark + core + mark + sel.slice(sel.length - trail) + value.slice(end), start: start + lead + m, end: end - trail + m };
}

// Turn the paragraph under the caret into a subhead (## ) or pull quote (> ), or back.
export function togglePrefix(value, pos, prefix) {
  const a = value.lastIndexOf('\n', pos - 1) + 1;
  const line = value.slice(a, (value.indexOf('\n', pos) + 1 || value.length + 1) - 1);
  const bare = line.replace(/^(## |> )/, '');
  const next = line.startsWith(prefix) ? bare : prefix + bare;
  return { value: value.slice(0, a) + next + value.slice(a + line.length), start: a + next.length, end: a + next.length };
}

// Rows of cells for the table-style fields (lists, events, overheard).
export const toRows = (text, cols) => String(text || '').split('\n').filter(l => l.trim()).map(l => { const c = l.split('|').map(x => x.trim()); while (c.length < cols) c.push(''); return c.slice(0, cols - 1).concat(c.slice(cols - 1).join(' / ')); });
export const fromRows = rows => rows.map(r => { const c = r.map(x => String(x || '').replace(/\|/g, '/').replace(/\n/g, ' ').trim()); while (c.length > 1 && !c[c.length - 1]) c.pop(); return c.join(' | '); }).filter(l => l.trim()).join('\n');
