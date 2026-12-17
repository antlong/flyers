// Shared document model. Imported by the server (validation, AI prompts)
// and the client (editor, renderer), so the two can never disagree.

export const TYPES = {
  feature: { label: 'Feature', budget: 750, text: 'body', title: 'headline',
    fields: ['kicker', 'headline', 'deck', 'byline', 'format', 'body', 'sources', 'image', 'imageWide', 'caption', 'credit'],
    hints: { body: 'Blank line between paragraphs. Start a paragraph with ## for a subhead, > for a pull quote, Q: for a question. Words inside quotation marks are the speaker’s own: edit them only to match what was said.' } },
  lead: { label: 'Lead article', budget: 320, text: 'body', title: 'headline',
    fields: ['kicker', 'headline', 'deck', 'byline', 'body', 'image', 'caption', 'wide'] },
  article: { label: 'Article', budget: 180, text: 'body', title: 'headline',
    fields: ['kicker', 'headline', 'byline', 'body', 'image', 'caption'] },
  review: { label: 'Review', budget: 130, text: 'body', title: 'title',
    fields: ['isbn', 'title', 'author', 'rating', 'body', 'reviewer', 'image', 'url'] },
  briefs: { label: 'News briefs', budget: 150, text: 'items', title: 'heading',
    fields: ['heading', 'items'],
    hints: { items: 'Blank line between briefs. Text before the first colon prints bold.' } },
  list: { label: 'Book list', budget: 110, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'numbered'],
    hints: { items: 'One per line: Title | Author | One-line note' } },
  overheard: { label: 'Overheard', budget: 70, text: 'items', title: 'heading',
    fields: ['heading', 'items'],
    hints: { items: 'One per line: What was said | Who or where (optional). Real lines only.' } },
  events: { label: 'Events', budget: 90, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'wide'],
    hints: { items: 'One per line: Date | Event | Details' } },
  callout: { label: 'Callout box', budget: 45, text: 'body', title: 'heading',
    fields: ['heading', 'body', 'url', 'urlLabel', 'invert', 'wide'] },
  filler: { label: 'Filler', budget: 40, text: 'text', title: 'text',
    fields: ['text', 'attribution'] },
  // Culture: what to watch and hear.
  films: { label: 'Free to watch', budget: 90, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'url', 'urlLabel', 'wide'],
    hints: { items: 'One per line: Title | Year | Where it is free | Why watch it' } },
  music: { label: 'New music', budget: 90, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'url', 'urlLabel'],
    hints: { items: 'One per line: Artist | Album | Out | A few words' } },
  // Community: the readers' own pages.
  voices: { label: 'From our readers', budget: 110, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'url', 'urlLabel'],
    hints: { items: 'One per line: What they wrote | Name. Real submissions only, word for word.' } },
  poll: { label: 'Reader poll', budget: 50, text: 'items', title: 'question',
    fields: ['heading', 'question', 'items', 'url', 'urlLabel'],
    hints: { items: 'One answer per line. Add a vote count to print the results as bars.' } },
  puzzle: { label: 'Word search', budget: 40, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'note', 'key'],
    hints: { items: 'Up to 16 words, 3 to 14 letters each. Author names and titles work well.' } },
  slip: { label: 'Cut-out slip', budget: 30, text: 'body', title: 'heading',
    fields: ['heading', 'body', 'slipLines', 'wide'],
    hints: { body: 'What you are asking for, and where to hand it in.' } },
  ads: { label: 'Classifieds', budget: 90, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'wide'],
    hints: { items: 'One per line: Category | The notice | How to reply' } },
  // Research: the forms a reported piece uses to show its working.
  facts: { label: 'Fact box', budget: 70, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'note'],
    hints: { items: 'One per line: Label | The fact. Only what you can stand behind.', note: 'Where the facts come from.' } },
  numbers: { label: 'By the numbers', budget: 40, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'note', 'wide'],
    hints: { items: 'One per line: The figure | What it counts. Three or four read best.', note: 'Where the figures come from.' } },
  timeline: { label: 'Timeline', budget: 90, text: 'items', title: 'heading',
    fields: ['heading', 'items', 'note'],
    hints: { items: 'One per line: When | What happened. In order.', note: 'Where the dates come from.' } },
  art: { label: 'Picture', title: 'caption', fields: ['image', 'caption'] },
  break: { label: 'Page break', fields: [] }
};

export const FIELDS = {
  kicker: { label: 'Label above headline', kind: 'text' },
  headline: { label: 'Headline', kind: 'text' },
  deck: { label: 'Deck (one line under the headline)', kind: 'text' },
  byline: { label: 'Byline', kind: 'text' },
  body: { label: 'Text', kind: 'area', rows: 11 },
  image: { label: 'Picture', kind: 'image' },
  caption: { label: 'Caption', kind: 'text' },
  isbn: { label: 'ISBN', kind: 'isbn' },
  title: { label: 'Book title', kind: 'text' },
  author: { label: 'Author', kind: 'text' },
  rating: { label: 'Rating', kind: 'rating' },
  reviewer: { label: 'Reviewed by', kind: 'text' },
  heading: { label: 'Heading', kind: 'text' },
  items: { label: 'Items', kind: 'area', rows: 8 },
  url: { label: 'Link for the QR code (empty for none)', kind: 'text' },
  urlLabel: { label: 'Short link text under the copy', kind: 'text' },
  invert: { label: 'White on black', kind: 'check' },
  wide: { label: 'Run across the full page width', kind: 'check' },
  text: { label: 'Quote, trivia or one-liner', kind: 'area', rows: 4 },
  attribution: { label: 'Attribution', kind: 'text' },
  format: { label: 'Format', kind: 'select', options: [['story', 'Story'], ['qa', 'Q&A']] },
  imageWide: { label: 'Picture runs across the full page width', kind: 'check' },
  credit: { label: 'Photo credit', kind: 'text' },
  sources: { label: 'Sources and reporting note', kind: 'text' },
  numbered: { label: 'Number the lines (for a best-seller chart)', kind: 'check' },
  question: { label: 'The question', kind: 'text' },
  note: { label: 'Small line underneath', kind: 'text' },
  key: { label: 'Print the answers (for the issue after)', kind: 'check' },
  slipLines: { label: 'Lines to write on', kind: 'select', options: [['3', '3 lines'], ['4', '4 lines'], ['6', '6 lines'], ['8', '8 lines']] }
};

const BOOL = new Set(['wide', 'invert', 'imageWide', 'numbered', 'key']);

// The Add menu, grouped the way an editor thinks about the sheet.
export const GROUPS = [
  { name: 'Stories', types: ['feature', 'lead', 'article', 'review', 'briefs'] },
  { name: 'Research', types: ['facts', 'numbers', 'timeline'] },
  { name: 'The store', types: ['events', 'list', 'overheard', 'callout'] },
  { name: 'Readers', types: ['voices', 'poll', 'slip', 'puzzle', 'ads'] },
  { name: 'Watch and listen', types: ['films', 'music'] },
  { name: 'Layout', types: ['filler', 'art', 'break'] }
];
export const ABOUT = {
  feature: 'The long piece on side one', lead: 'A shorter main story', article: 'A secondary story', review: 'A staff review with daggers',
  briefs: 'Short items under one heading', events: 'The calendar', list: 'Best sellers, staff picks, new arrivals', overheard: 'Real lines from the counter',
  callout: 'A boxed promo with a QR code', voices: 'Letters, two-sentence horror, reader picks', poll: 'A question to vote on, or last month’s results',
  slip: 'A coupon to fill in and hand over the counter', puzzle: 'A word search made from your words', ads: 'Notices from the community',
  facts: 'The checkable facts beside a story', numbers: 'Big figures that tell it fast', timeline: 'What happened, in order',
  films: 'Free, legal horror to stream', music: 'New dark releases', filler: 'A quote or one-liner', art: 'A picture on its own', break: 'Start side two'
};
// Blocks the layout engine may shorten (show fewer rows) before holding one back whole.
export const SHEDS = new Set(['list', 'films', 'music', 'voices', 'overheard']);
export const rowCount = b => String(b.items || '').split('\n').filter(l => l.trim()).length;
// What a new block starts with, so it is never an empty box.
export const SEED = {
  facts: { heading: 'At a glance', items: '[Label] | [The fact]\n[Label] | [The fact]\n[Label] | [The fact]' },
  numbers: { heading: 'By the numbers', items: '[Figure] | [What it counts]\n[Figure] | [What it counts]\n[Figure] | [What it counts]' },
  timeline: { heading: 'How it happened', items: '[When] | [What happened]\n[When] | [What happened]\n[When] | [What happened]' },
  films: { heading: 'Free to watch', items: '[Title] | [Year] | [Where it is free] | [Why watch it]' },
  music: { heading: 'New noise', items: '[Artist] | [Album] | [Out when] | [A few words]' },
  voices: { heading: 'Two-sentence horror', items: '[A reader’s story, word for word] | [Name]\n[Another] | [Name]', urlLabel: 'Send us yours' },
  poll: { heading: 'Reader poll', question: '[The question]', items: '[First answer]\n[Second answer]\n[Third answer]', urlLabel: 'Scan to vote' },
  puzzle: { heading: 'Word search', items: 'VAMPIRE, WEREWOLF, GHOUL, COFFIN, SEANCE, POLTERGEIST, CRYPT, OMEN, SHRIEK, GRAVE, HEX, WRAITH', note: 'Answers in the next issue.' },
  slip: { heading: 'Your turn', body: 'Write us a two-sentence horror story. Tear this off and hand it over the counter. The best ones run next issue.', slipLines: '4' },
  ads: { heading: 'Classifieds', items: 'Wanted | [The notice] | [How to reply]\nFor sale | [The notice] | [How to reply]' }
};

// Greyscale themes. Office toner printers handle solid black and clean line
// work well, and handle flat grey tints and big solid areas badly (mottling,
// banding), so every theme is built from solid black, white and line patterns.
export const THEMES = [
  { id: 'ink', name: 'Ink', note: 'Solid black bars and boxes. The boldest look. Uses the most toner, and a tired drum can streak the solids.' },
  { id: 'saver', name: 'Toner saver', note: 'Outlined bars and boxes, no solid blocks. Cheapest to print and the cleanest on a photocopier.' },
  { id: 'engraved', name: 'Engraved', note: 'Hatched line patterns in place of solid blocks. Texture without flat grey, which office printers render unevenly.' }
];

// Looks: the art direction. One choice sets the typefaces, the headline
// style, the furniture (labels, rules, panels) and which automatic touches
// are on. Every setting a look makes can still be changed by hand afterwards.
//   sky: teasers for the inside pages run above the nameplate
//   plate: 'caps' (condensed capitals) or 'black' (blackletter)
export const LOOKS = [
  { id: 'deadletter', name: 'Dead Letter', plate: 'own', plateK: 1.02, sky: false, text: "'Libre Caslon Text',Georgia,serif", lh: 1.36, set: { type: 'look', align: 'justify', rules: 'on' },
    note: 'Worn old-book type under a gothic nameplate, centred headlines and double rules. An antique paper found in an attic.' },
  { id: 'pulp', name: 'Pulp', plate: 'own', plateK: .62, sky: false, text: "'Zilla Slab',Georgia,serif", lh: 1.3, set: { type: 'look', align: 'justify', rules: 'off' },
    note: 'Fat slab capitals with hard shadows, a hollow nameplate and tilted tags. A 1950s horror comic.' },
  { id: 'shocker', name: 'Shocker', plate: 'caps', sky: true, set: { type: 'sans', align: 'justify', rules: 'on' },
    note: 'Tall capitals with an outlined echo, a reversed nameplate and black tags. Loud on a counter.' },
  { id: 'broadsheet', name: 'Paper of Record', plate: 'black', sky: false, set: { type: 'serif', align: 'justify', rules: 'on' },
    note: 'High-contrast serif headlines, centred decks and thick-and-thin rules. A serious newspaper.' },
  { id: 'roughcut', name: 'Rough Cut', plate: 'caps', plateK: .94, sky: false, baked: true, set: { type: 'sans', align: 'left', rules: 'on' },
    note: 'Woodtype with rough, worn edges on the nameplate and main headlines. Those are drawn as pictures when you export, so they print clean.' },
  { id: 'classic', name: 'Classic', plate: 'caps', sky: false, set: { type: 'sans', align: 'justify', rules: 'on' },
    note: 'Condensed black capitals over clean text. The original look.' },
  { id: 'fearlit', name: 'FearLit', plate: 'black', sky: true, set: { type: 'sans', align: 'left', rules: 'off' },
    note: 'Blackletter nameplate, heavy grotesque headlines, hard black tags and giant figures. The FearLit brand in print.' },
  { id: 'dossier', name: 'Dossier', plate: 'caps', sky: false, set: { type: 'serif', align: 'left', rules: 'on' },
    note: 'Serif text with typewriter labels, a filed line on the feature and hairline rules. Reads as reported and checked.' }
];
export const lookOf = design => LOOKS.find(l => l.id === design?.look) || LOOKS.find(l => l.id === 'classic');

// Paper. Everything on the page is in real inches, so each size is laid out
// for itself: more columns and bigger headlines on tabloid, fewer on a zine.
//   k: how much headline and nameplate sizes scale
export const PAPERS = {
  letter: { name: 'Letter, 8.5 × 11 in', w: 8.5, h: 11, cols: [2, 3, 4], col: 3, k: 1, pad: '.3in .32in .22in', gap: '.22in' },
  legal: { name: 'Legal, 8.5 × 14 in', w: 8.5, h: 14, cols: [2, 3, 4], col: 3, k: 1, pad: '.3in .32in .22in', gap: '.22in' },
  tabloid: { name: 'Tabloid, 11 × 17 in', w: 11, h: 17, cols: [3, 4, 5, 6], col: 4, k: 1.3, pad: '.4in .42in .3in', gap: '.24in', side: 0.42, gapIn: 0.24, rail: 2, fold: true },
  digest: { name: 'Half letter, 5.5 × 8.5 in (a folded zine)', w: 5.5, h: 8.5, cols: [1, 2], col: 2, k: 0.62, pad: '.26in .26in .18in', gap: '.17in' }
};
export const paperOf = design => PAPERS[design?.paper] || PAPERS.letter;
// A big sheet is laid out like a newspaper page: a narrow rail of short items
// down the right-hand side of page one, and the stories in wider columns beside it.
// Returns the rail's width in inches and the number of text columns left, or null.
export function railOf(design) {
  const p = paperOf(design);
  if (!p.rail || design?.rail === 'off' || !(design?.cols >= 4)) return null;
  const inner = p.w - 2 * p.side, col = (inner - p.gapIn * (design.cols - 1)) / design.cols;
  return { w: Math.round(Math.min(col, p.rail) * 1000) / 1000, cols: design.cols - 1 };
}
// Short items that can stand in the rail.
export const RAILS = new Set(['numbers', 'facts', 'timeline', 'list', 'overheard', 'voices', 'events', 'review', 'poll', 'films', 'music', 'briefs', 'callout', 'filler']);
// The best set of short blocks for a rail of a given height: as full as it can be without running over.
// Blocks the editor placed on side one are preferred when two sets fill it about equally.
export function pickRail(cands, height, gap) {
  const list = cands.slice(0, 14), n = list.length;
  let best = null;
  for (let mask = 1; mask < 1 << n; mask++) {
    let h = -gap, first = 0, count = 0;
    for (let i = 0; i < n; i++) if (mask >> i & 1) { h += list[i].h + gap; count++; if (list[i].first) first++; }
    if (h > height * 0.985) continue;
    const score = Math.round(h / height * 25) * 1000 + first * 10 + count;
    if (!best || score > best.score) best = { score, mask, fill: h / height };
  }
  if (!best || best.fill < 0.7) return [];
  return list.filter((_, i) => best.mask >> i & 1).map(c => c.id);
}
// Blocks a writer writes, with a word target and a place in the story budget.
export const STORY = new Set(['feature', 'lead', 'article', 'review', 'briefs']);
export const STATUS = [['', 'Not set'], ['idea', 'Idea'], ['assigned', 'Assigned'], ['draft', 'Draft in'], ['edited', 'Edited'], ['final', 'Final']];
export const targetOf = b => Number(b?.target) > 0 ? Math.round(Number(b.target)) : TYPES[b?.type]?.budget || 0;
// A story set as a module: headline across, text in this many columns under it.
// 0 means it runs as an ordinary block in one column. `flow` is the number of columns it sits in.
export function storyCols(b, flow, design) {
  if (!b || (b.type !== 'lead' && b.type !== 'article') || b.shape === 'column') return 0;
  const words = countWords(b.body);
  if (b.shape !== 'wide' && !(paperOf(design).w > 9 && flow >= 3 && (words >= 110 || (b.image && words >= 60)))) return 0;
  if (flow < 2) return 0;
  return words < 170 ? Math.min(flow, Math.max(2, flow - 2)) : words < 380 ? Math.max(2, flow - 1) : flow;
}
// Two short stories in a row share the width of a wide page, side by side.
export const storyHalf = (b, flow, design) => flow >= 4 && b?.type === 'article' && b.shape !== 'wide' && countWords(b.body) < 220 && storyCols(b, flow, design) > 0;
// Booklets: pages printed two to a sheet, in fold order, on the sheet twice the page's width.
export const BOOKLET = { letter: 'Tabloid (11 × 17 in)', digest: 'Letter (8.5 × 11 in)' };
// Settings that depend on each other are kept in step.
export function fixDesign(design) {
  const d = { ...design };
  if (d.theme === 'gothic') { d.theme = 'ink'; if (!d.look || d.look === 'classic') d.look = 'broadsheet'; }
  const p = paperOf(d);
  if (!p.cols.includes(d.cols)) d.cols = p.col;
  return d;
}

export const PAGE_CHOICES = [[1, 'One side'], [2, 'Two sides (one sheet)'], [3, '3 pages (two sheets, one blank side)'], [4, '4 pages (two sheets)'], [6, '6 pages (three sheets)'], [8, '8 pages (four sheets)']];
// "Side one" on a single sheet, "page 3" on anything longer.
export const pageName = (i, pages = 2, cap = false) => { const s = pages <= 2 ? 'side ' + (['one', 'two'][i] || i + 1) : 'page ' + (i + 1); return cap ? s[0].toUpperCase() + s.slice(1) : s; };

export const DESIGN_DEFAULT = {
  cols: 4, bodyPt: 9.5, density: 'regular', align: 'justify', rules: 'on',
  mast: 'large', type: 'sans', ink: 'red', images: 'gray', auto: true,
  // Printing: greyscale unless colour is switched on.
  mode: 'gray', theme: 'ink',
  // Art direction and paper.
  look: 'classic', paper: 'tabloid', plate: 'auto', teasers: 'auto', autoPull: true, headFit: true, labels: true,
  // How many pages the issue may run to. Two is one sheet printed on both sides.
  pages: 2,
  // Space-saving steps the layout engine may take, and the smallest text it may use.
  photos: 'large', pulls: 'all', lead: 'normal', heads: 'fit', minPt: 8.5, qrDots: 7,
  mayMast: true, mayPhotos: true, mayPulls: true, mayReorder: true,
  // A big sheet: the rail of short items on page one, and what the engine may do when an issue runs short.
  rail: 'auto', mayGrow: true, maxPt: 11, even: false, headUp: [], edgeQr: 'untested'
};
const DESIGN_RULES = {
  cols: v => [1, 2, 3, 4, 5, 6].includes(Number(v)) ? Number(v) : undefined,
  look: v => LOOKS.some(l => l.id === v) ? v : undefined,
  paper: v => PAPERS[v] ? v : undefined,
  plate: v => ['auto', 'caps', 'black', 'own'].includes(v) ? v : undefined,
  teasers: v => ['auto', 'on', 'off'].includes(v) ? v : undefined,
  autoPull: v => typeof v === 'boolean' ? v : undefined,
  headFit: v => typeof v === 'boolean' ? v : undefined,
  labels: v => typeof v === 'boolean' ? v : undefined,
  bodyPt: v => { const n = Math.round(Number(v) * 4) / 4; return n >= 8 && n <= 11.5 ? n : undefined; },
  maxPt: v => { const n = Math.round(Number(v) * 4) / 4; return n >= 10 && n <= 11.5 ? n : undefined; },
  rail: v => ['auto', 'on', 'off'].includes(v) ? v : undefined,
  mayGrow: v => typeof v === 'boolean' ? v : undefined,
  even: v => typeof v === 'boolean' ? v : undefined,
  headUp: v => Array.isArray(v) ? v.slice(0, 8).map(n => [1.15, 1.3, 1.45].includes(Number(n)) ? Number(n) : 1) : undefined,
  edgeQr: v => ['untested', 'ok', 'weak'].includes(v) ? v : undefined,
  minPt: v => { const n = Math.round(Number(v) * 4) / 4; return n >= 8 && n <= 9.5 ? n : undefined; },
  mode: v => ['gray', 'color'].includes(v) ? v : undefined,
  pages: v => PAGE_CHOICES.some(c => c[0] === Number(v)) ? Number(v) : undefined,
  theme: v => THEMES.some(t => t.id === v) || v === 'gothic' ? v : undefined,
  photos: v => ['large', 'small'].includes(v) ? v : undefined,
  pulls: v => ['all', 'one', 'none'].includes(v) ? v : undefined,
  lead: v => ['normal', 'tight'].includes(v) ? v : undefined,
  heads: v => ['fit', 'plain'].includes(v) ? v : undefined,
  qrDots: v => [5, 6, 7, 8].includes(Number(v)) ? Number(v) : undefined,
  mayMast: v => typeof v === 'boolean' ? v : undefined,
  mayPhotos: v => typeof v === 'boolean' ? v : undefined,
  mayPulls: v => typeof v === 'boolean' ? v : undefined,
  mayReorder: v => typeof v === 'boolean' ? v : undefined,
  density: v => ['compact', 'regular', 'roomy'].includes(v) ? v : undefined,
  align: v => ['justify', 'left'].includes(v) ? v : undefined,
  rules: v => ['on', 'off'].includes(v) ? v : undefined,
  mast: v => ['large', 'compact'].includes(v) ? v : undefined,
  type: v => ['sans', 'serif', 'look'].includes(v) ? v : undefined,
  ink: v => ['red', 'black'].includes(v) ? v : undefined,
  images: v => ['gray', 'hard', 'color'].includes(v) ? v : undefined,
  auto: v => typeof v === 'boolean' ? v : undefined
};
const META_KEYS = ['name', 'issue', 'date', 'strap', 'tagline', 'footer', 'logo'];

export const uid = () => 'b' + Math.random().toString(36).slice(2, 9);

export function countWords(s) {
  return String(s || '').trim().split(/\s+/).filter(Boolean).length;
}
export function blockWords(b) {
  const t = TYPES[b.type];
  return t && t.text ? countWords(b[t.text]) : 0;
}
export function blockTitle(b) {
  const t = TYPES[b.type];
  return String((t && t.title && b[t.title]) || '').replace(/\*/g, '');
}
// A gap is a bracketed note with words in it. An editorial [...] is not a gap.
export const hasGap = s => /\[[^\]\n]{0,79}[A-Za-z][^\]\n]{0,79}\]/.test(String(s || ''));
export function blockHasGap(b) {
  return (TYPES[b.type]?.fields || []).some(f => typeof b[f] === 'string' && f !== 'image' && f !== 'url' && hasGap(b[f]));
}

// Build a clean block of a known type from loose input (user or AI).
export function makeBlock(type, props = {}, id) {
  const t = TYPES[type];
  if (!t) return null;
  const b = { id: id || uid(), type };
  for (const f of t.fields) {
    const v = props[f];
    if (BOOL.has(f)) b[f] = v === true || v === 'true';
    else if (f === 'format') b[f] = v === 'qa' ? 'qa' : 'story';
    else if (f === 'slipLines') b[f] = ['3', '4', '6', '8'].includes(String(v)) ? String(v) : '4';
    else if (f === 'rating') { const n = Math.round(Number(v) * 2) / 2; b[f] = String(n >= 0 && n <= 5 ? n : 0); }
    else b[f] = v == null ? '' : String(v);
  }
  if (type === 'lead' && props.wide === undefined) b.wide = true;
  // Layout state: a block held back for lack of room, and where a long feature jumps to side two.
  if (props.off === true) b.off = true;
  // Rows shown when the layout engine has shortened a list to make room.
  if (SHEDS.has(type) && Number(props.cap) > 0) b.cap = Math.round(Number(props.cap));
  // Set by the user: pinned to the foot of its side, and how readily it may be held back.
  if (props.anchor === true && type !== 'feature' && type !== 'break') b.anchor = true;
  if ((props.rank === 'keep' || props.rank === 'low') && type !== 'feature' && type !== 'break') b.rank = props.rank;
  // Set by the layout engine: this block stands in the rail of its page.
  if (props.rail === true && RAILS.has(type)) b.rail = true;
  // Set by the user: a story forced across the page, or kept to one column.
  if ((type === 'lead' || type === 'article') && (props.shape === 'wide' || props.shape === 'column')) b.shape = props.shape;
  // The story budget: where the piece stands, its length, the brief given to the writer, and the facts already checked.
  if (STORY.has(type)) {
    if (STATUS.some(x => x[0] && x[0] === props.status)) b.status = props.status;
    if (Number(props.target) >= 20 && Number(props.target) <= 5000) b.target = Math.round(Number(props.target));
    if (props.brief) b.brief = String(props.brief).slice(0, 600);
    // The story as it was before it was cut to fit, so the full text can always be brought back.
    if (props.uncut && String(props.uncut) !== String(b[t.text] || '')) b.uncut = String(props.uncut).slice(0, 60000);
    if (Array.isArray(props.checked) && props.checked.length) b.checked = [...new Set(props.checked.map(x => String(x).slice(0, 120)))].slice(0, 200);
  }
  if (type === 'feature' && Number(props.split) > 0) {
    b.split = Math.round(Number(props.split));
    // A feature longer than two pages: the word count of each further page-sized part.
    const more = (Array.isArray(props.more) ? props.more : []).map(n => Math.round(Number(n))).filter(n => n > 0).slice(0, 7);
    if (more.length) b.more = more;
  }
  return b;
}

export function pageOf(doc, id) {
  let page = 1;
  for (const b of doc.blocks) {
    if (b.id === id) return page;
    if (b.type === 'break') page++;
  }
  return 0;
}
export function pages(doc) {
  const out = [[]];
  for (const b of doc.blocks) b.type === 'break' ? out.push([]) : out[out.length - 1].push(b);
  return out;
}

// Apply a list of edit operations and return a new document.
// Unknown ops, ids and fields are skipped rather than trusted.
export function applyOps(doc, ops) {
  let blocks = doc.blocks.slice();
  let design = { ...doc.design };
  let meta = { ...doc.meta };
  let applied = 0;
  const idx = id => blocks.findIndex(b => b.id === id);
  const insertAt = after => {
    if (after === 'start') return 0;
    const i = idx(after);
    return i < 0 ? blocks.length : i + 1;
  };
  for (const op of Array.isArray(ops) ? ops : []) {
    if (!op || typeof op !== 'object') continue;
    switch (op.op) {
      case 'update': {
        const i = idx(op.id);
        if (i < 0 || !op.fields) break;
        const cur = blocks[i];
        blocks[i] = makeBlock(cur.type, { ...cur, ...op.fields }, cur.id);
        applied++; break;
      }
      case 'add': {
        const nb = op.block && makeBlock(op.block.type, op.block);
        if (!nb) break;
        blocks.splice(insertAt(op.after ?? 'end'), 0, nb);
        applied++; break;
      }
      case 'remove': {
        const i = idx(op.id);
        if (i < 0) break;
        blocks.splice(i, 1); applied++; break;
      }
      case 'move': {
        const i = idx(op.id);
        if (i < 0 || op.after === op.id) break;
        const [m] = blocks.splice(i, 1);
        blocks.splice(insertAt(op.after ?? 'end'), 0, m);
        applied++; break;
      }
      case 'replace': {
        if (!Array.isArray(op.blocks)) break;
        const keep = new Map(blocks.map(b => [b.id, b]));
        const next = op.blocks.map(b => {
          if (!b) return null;
          const old = b.id && keep.get(b.id);
          return old ? makeBlock(old.type, { ...old, ...b }, old.id) : makeBlock(b.type, b);
        }).filter(Boolean);
        if (next.length) { blocks = next; applied++; }
        break;
      }
      case 'design': {
        for (const [k, v] of Object.entries(op.fields || {})) {
          const ok = DESIGN_RULES[k]?.(v);
          if (ok !== undefined) { design[k] = ok; applied++; }
        }
        break;
      }
      case 'meta': {
        for (const [k, v] of Object.entries(op.fields || {})) {
          if (META_KEYS.includes(k) && k !== 'logo') { meta[k] = String(v ?? ''); applied++; }
        }
        break;
      }
    }
  }
  // Never more page breaks than the issue has pages to break into, and never a leading or trailing one.
  let left = Math.max(0, (design.pages || 2) - 1);
  blocks = blocks.filter(b => b.type !== 'break' || left-- > 0);
  while (blocks.length && blocks[0].type === 'break') blocks.shift();
  while (blocks.length && blocks[blocks.length - 1].type === 'break') blocks.pop();
  return { doc: { ...doc, blocks, design: fixDesign(design), meta }, applied };
}

export function defaultMeta(profile = {}) {
  const d = new Date();
  return {
    name: profile.flyerName || 'The Thrillerdelphia Times',
    issue: '1',
    date: d.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    strap: 'Free. Take one.',
    tagline: 'Made in Philadelphia by Humans — F*@$ A.I.',
    footer: footerOf(profile),
    logo: ''
  };
}

export const footerOf = (p = {}) => [p.store, p.address, p.url, p.hours].filter(Boolean).join('. ') + '.';

// When the store profile changes, issues follow: anything still showing the old
// profile value is updated, anything the user rewrote by hand is left alone.
export function syncProfile(doc, was = {}, now = {}) {
  let changed = false;
  const meta = { ...doc.meta };
  if (was.flyerName !== now.flyerName && (meta.name === was.flyerName || !meta.name)) { meta.name = now.flyerName; changed = true; }
  if (footerOf(was) !== footerOf(now) && (meta.footer === footerOf(was) || !meta.footer)) { meta.footer = footerOf(now); changed = true; }
  const blocks = doc.blocks.map(b => {
    if (b.type !== 'callout') return b;
    let c = b;
    if (was.club !== now.club && b.body === was.club) c = { ...c, body: now.club };
    if (was.reviewUrl !== now.reviewUrl && b.url && b.url === was.reviewUrl) c = { ...c, url: now.reviewUrl };
    if (c !== b) changed = true;
    return c;
  });
  return changed ? { ...doc, meta, blocks } : doc;
}

export function standingBlocks(profile = {}) {
  const out = [];
  if (profile.club) out.push(makeBlock('callout', { heading: 'Join the Horror Club', body: profile.club, invert: true }));
  if (profile.reviewUrl) out.push(makeBlock('callout', { heading: 'Tell the internet', body: 'Enjoyed your visit? Scan the code and leave us a Google review.', url: profile.reviewUrl }));
  return out;
}

export function starterDoc(profile = {}) {
  const st = standingBlocks(profile);
  const blocks = [
    makeBlock('feature', { kicker: 'The feature', headline: 'Paste your article here',
      deck: 'Press Paste article at the top of the window. The layout takes care of itself.',
      byline: 'This is placeholder text',
      body: 'Side one of the sheet belongs to one article. To add it, press **Paste article** at the top of the window and paste the text from your site or your notes. That is the whole job.\n\nThe app finds the headline, the subheads and the photo captions. It sets a pull quote using words already in the piece. If the article is too long for one side, it carries over to side two, and the blocks there move to make room.\n\n> Paste it in. The page sorts itself out.\n\n## After that\n\nClick anything on the page to edit it. When you change the article, the page lays itself out again. Photos can be added in the same paste window or from the Block panel.\n\n## The other side\n\nSide two is the life of the store: what is coming up, what sold, what the staff are reading, what somebody said at the counter. Click those blocks to edit them, drag them in the Outline to reorder, or delete the ones you do not need.' }),
    makeBlock('break'),
    makeBlock('events', { heading: 'On the calendar', wide: true, items: '[Date] | [Event] | [Time, place, tickets]\n[Date] | [Event] | [Time, place, tickets]\n[Date] | [Event] | [Time, place, tickets]' }),
    makeBlock('overheard', { heading: 'Overheard at the counter', items: '[Something a customer actually said] | [Who, roughly]\n[Another line from the Log]' }),
    makeBlock('review', { title: '[Book title]', author: '[Author]', rating: '0', body: '[Your take: what it is, who it’s for, and the one thing about it you can’t shake]', reviewer: '[Staff name]' }),
    makeBlock('list', { heading: 'The ledger', numbered: true, items: ['[Best seller this month] | [Author] | [Why it moved]', '[Second] | [Author] | ', '[Third] | [Author] | '].join('\n') }),
    st[0],
    makeBlock('briefs', { heading: 'Shop notes', items: 'First note: Restocks, signed copies, changes to hours. A sentence or two each.\n\nSecond note: The text before the first colon prints bold.' }),
    st[1]
  ].filter(Boolean);
  return { meta: defaultMeta(profile), design: { ...DESIGN_DEFAULT }, blocks };
}

export function blankDoc(profile = {}) {
  return { meta: defaultMeta(profile), design: { ...DESIGN_DEFAULT },
    blocks: [makeBlock('feature', { headline: 'Headline' }), makeBlock('break'), ...standingBlocks(profile)] };
}

export function normalizeDoc(doc, profile = {}) {
  const base = starterDoc(profile);
  const design = { ...DESIGN_DEFAULT };
  // An issue saved before paper sizes existed was made for Letter, and stays Letter.
  if (doc.design && !PAPERS[doc.design.paper]) { design.paper = 'letter'; design.cols = 3; }
  for (const [k, v] of Object.entries(doc.design || {})) {
    const ok = DESIGN_RULES[k]?.(v);
    if (ok !== undefined) design[k] = ok;
  }
  if (doc.design && doc.design.cols === undefined) design.cols = paperOf(design).col;
  // The smallest scannable QR square is a fact about the printer, so it follows Settings into every issue.
  if (DESIGN_RULES.qrDots(profile?.qrDots) !== undefined) design.qrDots = DESIGN_RULES.qrDots(profile.qrDots);
  if (DESIGN_RULES.edgeQr(profile?.edgeQr) !== undefined) design.edgeQr = DESIGN_RULES.edgeQr(profile.edgeQr);
  return {
    ...doc,
    meta: { ...base.meta, ...(doc.meta || {}) },
    design: fixDesign(design),
    blocks: (doc.blocks || []).map(b => b && makeBlock(b.type, b, b.id)).filter(Boolean)
  };
}

// Things worth a look before printing that the page itself does not show.
// Each item names the block so the editor can jump to it.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function eventDate(text, today = new Date()) {
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(String(text || ''));
  if (!m) return null;
  const d = new Date(today.getFullYear(), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]));
  if (today - d > 300 * 864e5) d.setFullYear(d.getFullYear() + 1);
  return d;
}
export function preflight(doc, today = new Date()) {
  const out = [], day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (const b of doc.blocks || []) {
    if (b.off || b.type === 'break') continue;
    const add = text => out.push({ id: b.id, text });
    if (b.type === 'feature') for (const p of String(b.body || '').split(/\n\s*\n/)) {
      const t = p.trim();
      if (t.startsWith('!! ') && !/ \| \S/.test(t)) add('A caption in the article has no picture, so neither prints: “' + t.slice(3, 48) + (t.length > 48 ? '…' : '') + '”');
    }
    if (b.type === 'art' && !b.image) add('The picture block has no picture.');
    if (SHEDS.has(b.type) && b.cap > 0 && b.cap < rowCount(b)) add(`${TYPES[b.type].label} prints ${b.cap} of its ${rowCount(b)} lines to save room. Put the ones that matter most first.`);
    if (b.type === 'poll' && !b.url && !String(b.items || '').split('\n').some(l => /\|\s*\d+\s*$/.test(l))) add('The poll has no link to vote and no results, so readers cannot answer it.');
    if (b.type === 'puzzle' && String(b.items || '').split(/[\n,;|]+/).filter(w => w.replace(/[^A-Za-z]/g, '').length >= 3).length < 6 && !hasGap(b.items)) add('The word search has fewer than six usable words.');
    if (b.url && !/^https:\/\//i.test(String(b.url).trim())) add('The QR link does not start with https://, so phones may not open it.');
    if (b.type === 'events') for (const row of String(b.items || '').split('\n')) {
      const d = eventDate(row.split('|')[0], today);
      if (d && d < day) add('This event date has passed: ' + row.split('|').slice(0, 2).map(s => s.trim()).join(', '));
    }
  }
  // Design check: the rules a page editor applies by eye.
  const body = b => String(b.body || '');
  const wordsIn = b => ['body', 'items', 'text'].reduce((n, f) => n + (typeof b[f] === 'string' ? b[f].split(/\s+/).filter(Boolean).length : 0), 0);
  const feat = (doc.blocks || []).find(b => b.type === 'feature' && !b.off);
  if (feat && !hasGap(feat.body)) {
    const running = body(feat).split(/\n\s*\n/).filter(p => !/^(## |> |!! )/.test(p.trim())).join(' ').split(/\s+/).filter(Boolean).length;
    const subs = (body(feat).match(/^## /gm) || []).length;
    if (running > 650 && subs === 0) out.push({ id: feat.id, text: `The article runs ${running} words with no subheads. Two or three give readers a way in: put the cursor in a paragraph and press Subhead.` });
  }
  const VISUAL = new Set(['art', 'numbers', 'puzzle', 'poll', 'slip', 'callout', 'timeline', 'facts', 'events', 'review', 'films', 'music', 'ads']);
  const total = doc.design?.pages || 2;
  pages(doc).forEach((g, i) => {
    const live = g.filter(b => !b.off);
    const words = live.reduce((n, b) => n + wordsIn(b), 0);
    const relief = live.some(b => VISUAL.has(b.type) || b.image || b.url || /^(> |!! )/m.test(body(b)) || (b.type === 'feature' && doc.design?.autoPull !== false && doc.design?.pulls !== 'none'));
    if (words > 320 && !relief && live.length) out.push({ id: live[0].id, text: `${pageName(i, total, true)} is all running text. A picture, a pull quote, By the numbers or a boxed item gives the eye somewhere to land.` });
  });
  return out;
}

// ---- the next issue: same shape, last month's copy cleared out ----
const GAPS = {
  feature: { kicker: 'The feature', headline: 'Paste your article here', deck: 'Press Paste article at the top of the window.', byline: '', body: 'Last issue’s article has been cleared. Press **Paste article** and paste the new one.', sources: '', image: '', caption: '', credit: '' },
  lead: { headline: '[Headline]', deck: '', body: '[This month’s story]', image: '', caption: '' },
  article: { headline: '[Headline]', body: '[This month’s story]', image: '', caption: '' },
  review: { isbn: '', title: '[Book title]', author: '[Author]', rating: '0', body: '[Your take: what it is, who it’s for, the thing you can’t shake]', image: '', url: '' },
  briefs: { items: '[First note]: [A sentence or two]' },
  overheard: { items: '[Something a customer actually said] | [Who, roughly]' },
  voices: { items: '[A reader’s submission, word for word] | [Name]' },
  filler: { text: '[A quote, a fact or a one-liner]', attribution: '' }
};
// "January 2027" or "Jan 2027" as a count of months, or null when the date line is written some other way.
export function monthOf(text) {
  const m = /^\s*([a-z]{3})[a-z]*\.?\s+(\d{4})\s*$/i.exec(String(text || ''));
  const i = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return i < 0 ? null : Number(m[2]) * 12 + i;
}
export function nextIssue(src, today = new Date(), highest = 0) {
  const n = parseInt(src.meta?.issue, 10);
  const month = today.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const notes = [];
  const blocks = (src.blocks || []).map(b => {
    const base = { ...b }; delete base.off; delete base.cap; delete base.split; delete base.more;
    if (GAPS[b.type]) return makeBlock(b.type, { ...base, ...GAPS[b.type] }, b.id);
    if (b.type === 'events') {
      const rows = String(b.items || '').split('\n').filter(l => l.trim());
      const keep = rows.filter(l => { const d = eventDate(l.split('|')[0], today); return !d || d >= day; });
      if (keep.length < rows.length) notes.push(`${rows.length - keep.length} past event${rows.length - keep.length > 1 ? 's' : ''} removed`);
      return makeBlock(b.type, { ...base, items: keep.length ? keep.join('\n') : '[Date] | [Event] | [Time, place, tickets]' }, b.id);
    }
    if (b.type === 'list') return makeBlock(b.type, { ...base, items: b.numbered ? '[Best seller this month] | [Author] | [Why it moved]' : '[Title] | [Author] | [One-line note]' }, b.id);
    if (b.type === 'films' || b.type === 'music') return makeBlock(b.type, { ...base, items: SEED[b.type].items, url: '' }, b.id);
    if (b.type === 'poll') {
      const voted = String(b.items || '').split('\n').some(l => /\|\s*\d+\s*$/.test(l));
      // An open poll becomes the place for its results; a results box makes way for a new question.
      if (!voted && !hasGap(b.question)) { notes.push('the poll is ready for last issue’s results'); return makeBlock(b.type, { ...base, heading: 'Last issue you said', url: '', urlLabel: '' }, b.id); }
      return makeBlock(b.type, { ...base, ...SEED.poll, url: b.url }, b.id);
    }
    if (b.type === 'puzzle') {
      if (!b.key) { notes.push('the word search now prints last issue’s answers'); return makeBlock(b.type, { ...base, heading: 'Last issue’s answers', key: true, note: '' }, b.id); }
      return makeBlock(b.type, { ...base, ...SEED.puzzle, items: '[New words, separated by commas]', key: false }, b.id);
    }
    return makeBlock(b.type, base, b.id);
  }).filter(Boolean);
  // The number follows the highest issue there is, not just the one copied. The date is the month after the
  // copied issue's own date, and never earlier than this month.
  const top = Math.max(isNaN(n) ? 0 : n, Number(highest) || 0);
  const was = monthOf(src.meta?.date), now = today.getFullYear() * 12 + today.getMonth();
  const at = was === null ? null : Math.max(was + 1, now);
  const date = at === null ? (src.meta?.date === month ? nextMonth : month) : new Date(Math.floor(at / 12), at % 12, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const meta = { ...src.meta, issue: top ? String(top + 1) : src.meta?.issue || '', date };
  return { doc: { ...src, meta, blocks }, notes };
}
