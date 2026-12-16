// Proofreading with Harper, a grammar checker that runs entirely on this
// computer: nothing typed here is sent anywhere, and no AI model is involved.
// It is loaded the first time it is asked for, so the app starts no slower.
import { TYPES, FIELDS } from '../shared/blocks.js';

let ready = null;
async function linter() {
  if (!ready) ready = (async () => {
    const harper = await import('harper.js');
    const { slimBinaryInlined } = await import('harper.js/slimBinaryInlined');
    const l = new harper.LocalLinter({ binary: slimBinaryInlined, dialect: harper.Dialect.American });
    await l.setup();
    return l;
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const wordsOf = text => String(text || '').split(/[^\p{L}\p{N}'’.-]+/u).map(w => w.replace(/^[.'’-]+|[.'’-]+$/g, '').toLowerCase()).filter(Boolean);
// Parts of the text that are not prose to be corrected: *titles*, [gaps], links, picture lines.
function quiet(text) {
  const out = [];
  for (const re of [/\*[^*\n]+\*/g, /\[[^\]\n]*\]/g, /https?:\/\/\S+|\b[\w-]+\.(?:com|org|net|co|io)\S*/gi, /^!! .*$/gm]) for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length]);
  return out;
}
export async function proofText(text, known = new Set()) {
  text = String(text || '');
  if (text.trim().length < 3) return [];
  const l = await linter();
  const skip = quiet(text), out = [];
  for (const lint of await l.lint(text)) {
    const span = lint.span(), start = span.start, end = span.end, bad = text.slice(start, end), kind = lint.lint_kind();
    if (skip.some(([a, b]) => start < b && end > a)) continue;
    if (known.has(bad.toLowerCase().replace(/[’']s$/, ''))) continue;          // a name from Settings, or a word the user accepted
    if (kind === 'Spelling') {
      // A capitalised word in the middle of a sentence is almost always a name; a checker cannot know names.
      const before = text.slice(0, start).trimEnd();
      if (/^\p{Lu}/u.test(bad) && before && !/[.!?:“"\n]$/.test(before)) continue;
      if (/^\p{Lu}[.]?$/u.test(bad) || /\d/.test(bad)) continue;
    }
    let fix = null;
    try { const s = lint.suggestions()[0]; if (s) { const t = s.get_replacement_text(); fix = typeof t === 'string' ? t : (String(s.kind?.()) === '1' ? '' : null); } } catch { /* no suggestion */ }
    // "A" at the start of a headline should become "An", not "AN".
    if (fix && fix.length > 1 && fix === fix.toUpperCase() && !(bad.length > 1 && bad === bad.toUpperCase())) fix = /^\p{Lu}/u.test(bad) ? fix[0] + fix.slice(1).toLowerCase() : fix.toLowerCase();
    let message = ''; try { message = String(lint.message() || ''); } catch { /* none */ }
    out.push({ start, end, bad, fix, kind, message: message.replace(/`/g, '') });
  }
  return out;
}
// Every piece of running text in an issue. Names from Settings and words the user has accepted are not flagged.
export async function proofDoc(doc, profile = {}) {
  const known = new Set([...wordsOf(profile.authors), ...wordsOf(profile.store), ...wordsOf(profile.flyerName), ...wordsOf(profile.dictionary), ...wordsOf(doc.meta?.name)]);
  const flags = [];
  for (const b of doc.blocks || []) {
    if (b.off || !TYPES[b.type]) continue;
    for (const f of TYPES[b.type].fields) {
      const kind = FIELDS[f]?.kind;
      if (!['text', 'area'].includes(kind) || ['url', 'isbn', 'image', 'urlLabel'].includes(f) || typeof b[f] !== 'string') continue;
      for (const x of await proofText(b[f], known)) { flags.push({ id: b.id, field: f, ...x }); if (flags.length >= 80) return { flags, more: true }; }
    }
  }
  return { flags, more: false };
}
