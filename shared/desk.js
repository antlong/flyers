// The writers' desk: tools that help the people who write the flyer, without
// writing anything for them. Everything in this file runs on this computer.
import { TYPES, STORY, STATUS, targetOf, blockWords, blockTitle, countWords } from './blocks.js';

const MONTH = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec';
const DAY = 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday';
const NUM = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozen|twice|half|doubled|tripled';
// Capitalised words that open a sentence without being a name.
const OPENERS = new Set(('The A An It He She They We I In On At But And Or So That This These Those What When Where Why How Who Last Next Not No Nobody Nothing Everyone Every Each Since There Here If For From With Without After Before By As To Of All Some Most Many Two Three Four Five Six Seven Eight Nine Ten Then Now Still Even Only Just Yes Our My His Her Their Its One Once Asked People Readers Small New Old Hours Wanted Signed').split(' '));
const CAL = new RegExp(`^(?:${MONTH}|${DAY})$`);

// A full stop inside a figure (28.99) does not end a sentence.
const sentences = text => (String(text || '').replace(/\s+/g, ' ').replace(/(\d)\.(\d)/g, '$1\u2024$2').match(/[^.!?]+(?:[.!?]+[”"’']?|$)/g) || []).map(s => s.replace(/\u2024/g, '.'));
const clip = (s, n = 150) => { s = String(s).trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// Everything in a piece of text that someone should check before it prints:
// names, numbers, dates, titles and quoted speech. Found by pattern, not by AI,
// so it can miss things and it will sometimes flag a word that is not a fact.
export function facts(text) {
  const out = [], seen = new Set();
  const add = (kind, value, context) => {
    value = String(value).replace(/\s+/g, ' ').trim();
    const key = kind + ':' + value.toLowerCase();
    if (!value || seen.has(key)) return;
    seen.add(key); out.push({ kind, text: value, key, context: clip(context) });
  };
  const body = String(text || '').split(/\n/).filter(l => !l.trim().startsWith('!! ')).join('\n').replace(/^(?:## |> |Q: |A: )/gm, '');
  // A heading or a line of a list has no full stop: each line is read by itself.
  for (const s of body.split(/\n+/).flatMap(sentences)) {
    const sent = s.trim();
    if (!sent) continue;
    for (const m of sent.matchAll(/\*([^*]{2,80})\*/g)) add('title', m[1], sent);
    for (const m of sent.matchAll(/[“"]([^”"]{12,})[”"]/g)) if (countWords(m[1]) >= 4) add('quote', clip(m[1].replace(/[,.;:]+$/, ''), 90), sent);
    let plain = sent.replace(/\*[^*]+\*/g, ' ');
    const dated = new RegExp(`\\b(?:(?:${DAY}),? )?(?:${MONTH})\\.? \\d{1,2}(?:, \\d{4})?\\b|\\b(?:${MONTH})\\.? \\d{4}\\b|\\b(?:in|since|by|of|from|until) ((?:19|20)\\d{2})\\b|\\b(?:${DAY})s?\\b(?: in (?:${MONTH})\\b)?|\\b(?:in|of|on|last|next|every|each|since|until|by|from) (?:January|February|March|April|May|June|July|August|September|October|November|December)\\b(?! \\d)`, 'g');
    for (const m of plain.matchAll(dated)) add('date', m[1] || m[0].replace(/^(?:in|of|on|last|next|every|each|since|until|by|from) (?=[A-Z])/, ''), sent);
    // A date's own figures are not counted again as numbers.
    plain = plain.replace(dated, m => m.replace(/\d/g, ' '));
    for (const m of plain.matchAll(/(?:\$\s?)?\b\d[\d,]*(?:\.\d+)?(?:\s?(?:%|percent|million|billion|thousand|hundred|dollars|cents|pages|copies|people|years|days|hours|minutes|weeks|months|titles|books|members|pm|am|PM|AM))?/g)) {
      add('number', m[0].replace(/,+$/, ''), sent);
    }
    for (const m of plain.matchAll(new RegExp(`\\b(?:(?:${NUM})(?:[ -](?:and )?(?:${NUM}))*)\\b(?: [a-z]+)?`, 'gi'))) {
      if (/^(?:half|twice|doubled|tripled)$/i.test(m[0].trim())) add('number', m[0], sent);
      else add('number', m[0].toLowerCase().replace(/ (?:of|and|or|the|a|an|to|in|is|was|were|by|now|at|on|for|that|who|which|it|they|as|but|so|then|each|every|per|out|up|more|less|or so)$/, ''), sent);
    }
    // Names: runs of capitalised words. A single capitalised word at the start of a sentence is just a sentence starting.
    const words = plain.replace(/[“”"()]/g, ' ').split(/\s+/).filter(Boolean);
    let run = [], startsAt = 0;
    const flush = () => {
      let r = run.slice();
      if (startsAt === 0 && r.length && OPENERS.has(r[0])) r = r.slice(1);
      else if (startsAt === 0 && r.length === 1) r = [];
      r = r.filter(w => !CAL.test(w));
      while (r.length && OPENERS.has(r[0])) r = r.slice(1);
      if (r.length) add('name', r.join(' '), sent);
      run = [];
    };
    words.forEach((w, i) => {
      const bare = w.replace(/^[^\p{L}]+|[^\p{L}’']+$/gu, '').replace(/[’']s$/, '');
      const cap = /^\p{Lu}[\p{L}’'-]+$/u.test(bare) && bare !== 'I';
      if (cap) { if (!run.length) startsAt = i; run.push(bare); if (/[,;:.!?]$/.test(w)) flush(); }
      else flush();
    });
    flush();
  }
  // "Reyes" after "Dana Reyes" is the same person: one line to check, not two.
  const full = out.filter(f => f.kind === 'name' && f.text.includes(' ')).flatMap(f => f.text.split(' '));
  return out.filter(f => !(f.kind === 'name' && !f.text.includes(' ') && full.includes(f.text)));
}
export const KINDS = [['name', 'Names'], ['number', 'Numbers'], ['date', 'Dates'], ['title', 'Titles'], ['quote', 'Quoted words']];
// The facts in one block, from the fields that hold its copy.
export function blockFacts(b) {
  const t = TYPES[b?.type];
  if (!t) return [];
  const parts = [b.headline, b.deck, b.title && '*' + String(b.title).replace(/\*/g, '') + '*', b.author, b[t.text]].filter(Boolean);
  return facts(parts.join('.\n'));
}
export function factCount(b) {
  const all = blockFacts(b), done = new Set(b.checked || []);
  return { total: all.length, checked: all.filter(f => done.has(f.key)).length };
}

// How many words the sheet holds at ordinary text size, worked back from the measured layout.
export function sheetWords(doc, info) {
  const written = doc.blocks.filter(b => !b.off).reduce((n, b) => n + blockWords(b), 0);
  if (!info || !info.fill?.length || !written) return { written, holds: 0, room: 0 };
  const pages = info.pages || 2, used = info.fill.reduce((n, f) => n + f, 0) / 100 / Math.max(pages <= 2 ? pages : info.fill.length, 1);
  if (used < 0.05) return { written, holds: 0, room: 0 };
  // Text set larger than 10 pt, or with extra air, is the engine filling space: the same words take less room at 10 pt.
  const scale = Math.pow(Math.max(1, info.pt / 10), 2) * (info.roomy ? 1.06 : 1);
  const holds = Math.round(written / used * scale / 10) * 10;
  return { written, holds, room: Math.max(0, Math.round((holds - written) / 10) * 10) };
}

const statusName = s => (STATUS.find(x => x[0] === (s || '')) || STATUS[0])[1];
// The stories of an issue as a plain-text sheet to send to the writers.
export function assignmentSheet(doc) {
  const m = doc.meta || {};
  const lines = [`${m.name || 'The flyer'}, No. ${m.issue || ''} (${m.date || ''})`.replace(' ()', ''), 'Story assignments', ''];
  let n = 0;
  for (const b of doc.blocks) {
    if (!STORY.has(b.type)) continue;
    n++;
    const title = blockTitle(b) || '(no working title yet)';
    const who = String(b.byline || b.reviewer || '').replace(/^by\s+/i, '');
    lines.push(`${n}. ${TYPES[b.type].label}: ${title}`);
    lines.push(`   Writer: ${who || 'not assigned'}   Length: about ${targetOf(b)} words   Status: ${statusName(b.status)}${blockWords(b) ? `   Written so far: ${blockWords(b)} words` : ''}`);
    if (b.brief) lines.push(`   Brief: ${b.brief}`);
    lines.push('');
  }
  if (!n) lines.push('No stories in this issue yet.', '');
  lines.push('House rules: real names and real quotes only, said the way they were said. Send the names, dates and numbers you could not check so someone else can.');
  return lines.join('\n');
}

// Black ink for a run. A cartridge's rated pages are Letter pages at about 5% cover, so a page's cost scales with its cover and its size.
export function inkCost(cover, paper, profile) {
  const price = Number(profile.inkPrice) || 0, yieldPages = Number(profile.inkYield) || 0, copies = Math.max(1, Math.round(Number(profile.copies) || 1));
  if (!price || !yieldPages || !cover.length) return null;
  const rated = cover.reduce((n, c) => n + c / 5, 0) * (paper.w * paper.h) / (8.5 * 11);
  const each = rated * price / yieldPages;
  return { rated: Math.round(rated * 10) / 10, each, copies, run: each * copies, cartridges: rated * copies / yieldPages };
}
