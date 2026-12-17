import { units, wordsLeft, wordCount } from '../shared/trim.js';
import Anthropic from '@anthropic-ai/sdk';
import { TYPES, blockWords, pages } from '../shared/blocks.js';
import { getSettings, apiKey } from './store.js';
import { loadPage } from './web.js';

// Web search versions, newest first. The newer one filters results before the
// model reads them, which costs less. If the account or model rejects it, the
// app steps down to the basic one and remembers that for the session.
const SEARCH_TYPES = [...new Set([process.env.WEB_SEARCH_TOOL || 'web_search_20260209', 'web_search_20250305'])];
const caps = { strict: true, search: 0 };
const searchTool = (n = 5) => ({ type: SEARCH_TYPES[caps.search], name: 'web_search', max_uses: n });

// Strict tools: the API guarantees the reply matches the schema exactly. That
// needs every object closed and every property required, so optional values
// are sent as empty strings or empty lists.
function strict(tool) {
  const close = sch => {
    if (!sch || typeof sch !== 'object') return sch;
    const out = { ...sch };
    if (out.type === 'object' && out.properties) {
      out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, close(v)]));
      out.required = Object.keys(out.properties); out.additionalProperties = false;
    }
    if (out.type === 'array' && out.items) out.items = close(out.items);
    return out;
  };
  return { ...tool, strict: true, input_schema: close(tool.input_schema) };
}
const loose = ({ strict: _s, ...tool }) => tool;

export class AppError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

async function session() {
  const settings = await getSettings();
  const key = apiKey(settings);
  if (!key) throw new AppError('NO_KEY', 'Add your Anthropic API key in Settings to use the AI tools.');
  return { settings, client: new Anthropic({ apiKey: key, maxRetries: 2, timeout: 5 * 60 * 1000 }) };
}

function explain(err, model) {
  if (err instanceof AppError) return err;
  const s = err?.status;
  if (s === 401 || s === 403) return new AppError('BAD_KEY', 'Anthropic rejected the API key. Check it in Settings.');
  if (s === 404) return new AppError('BAD_MODEL', `The model “${model}” was not found. Pick another model in Settings.`);
  if (s === 429) return new AppError('RATE', 'Rate limit reached. Wait a minute and try again.', 429);
  if (s === 529 || s >= 500) return new AppError('BUSY', 'The AI service is overloaded. Try again in a moment.', 503);
  if (err?.name === 'APIConnectionError' || err?.name === 'APIConnectionTimeoutError') return new AppError('NET', 'Could not reach the AI service. Check your internet connection.', 502);
  return new AppError('AI', err?.error?.error?.message || err?.message || 'The AI request failed.', 500);
}

/* ---------- schemas ---------- */
const FIELD_NAMES = [...new Set([...Object.values(TYPES).flatMap(t => t.fields).filter(f => f !== 'image' && f !== 'split'),
  'cols', 'bodyPt', 'density', 'align', 'rules', 'mast', 'type', 'name', 'issue', 'date', 'strap', 'tagline', 'footer'])];
const PAIRS = { type: 'array', description: 'Field changes as name and value pairs. Booleans are "true" or "false". Empty list when there are none.',
  items: { type: 'object', properties: { name: { type: 'string', enum: FIELD_NAMES }, value: { type: 'string' } } } };
const EDIT_TOOL = strict({
  name: 'apply_edits',
  description: 'Apply changes to the flyer. Call this exactly once, as the last thing you do, even when no change is needed (then pass an empty ops list).',
  input_schema: {
    type: 'object',
    properties: {
      reply: { type: 'string', description: 'One to three plain sentences telling the user what you did or found. No markdown.' },
      needs: { type: 'array', items: { type: 'string' }, description: 'Facts or decisions only the user can supply, one short line each. Empty list when there are none.' },
      ops: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            op: { type: 'string', enum: ['update', 'add', 'remove', 'move', 'replace', 'design', 'meta'] },
            id: { type: 'string', description: 'Target block id for update, remove and move. Empty otherwise.' },
            after: { type: 'string', description: 'For add and move: the id of the block to place it after, or "start" or "end". Empty otherwise.' },
            fields: { ...PAIRS, description: 'For update: the block fields to change. For design: cols (2|3|4), density (compact|regular|roomy), align (justify|left), rules (on|off), mast (large|compact), type (sans|serif). For meta: name, issue, date, strap, tagline, footer. Empty list otherwise.' },
            blocks: { type: 'array', description: 'For add: one new block. For replace: the complete new block list, in order. Empty list otherwise.',
              items: { type: 'object', properties: {
                type: { type: 'string', enum: Object.keys(TYPES).filter(t => t !== 'art') },
                id: { type: 'string', description: 'The id of an existing block to keep as it is (only its listed fields change). Empty for a new block.' },
                fields: PAIRS } } }
          }
        }
      }
    }
  }
});
// Turns the strict wire format back into the plain operations the editor applies.
// Also accepts the older loose format.
const pairs = f => Array.isArray(f) ? Object.fromEntries(f.filter(p => p && p.name).map(p => [p.name, p.value === 'true' ? true : p.value === 'false' ? false : p.value])) : (f && typeof f === 'object' ? f : {});
const blockOf = b => b && typeof b === 'object' ? { ...(Array.isArray(b.fields) ? pairs(b.fields) : (({ fields, ...rest }) => rest)(b)), type: b.type, ...(b.id ? { id: b.id } : {}) } : null;
export function normalizeOps(ops) {
  return (Array.isArray(ops) ? ops : []).filter(o => o && typeof o === 'object').map(o => {
    const out = { op: o.op };
    if (o.id) out.id = o.id;
    if (o.after) out.after = o.after;
    if (o.op === 'update' || o.op === 'design' || o.op === 'meta') out.fields = pairs(o.fields);
    const list = (Array.isArray(o.blocks) ? o.blocks : []).map(blockOf).filter(Boolean);
    if (o.op === 'add') out.block = o.block ? blockOf(o.block) : list[0];
    if (o.op === 'replace') out.blocks = list;
    return out;
  });
}
const NEWS_TOOL = strict({
  name: 'report_news',
  description: 'Report the news items you found. Call exactly once.',
  input_schema: {
    type: 'object', required: ['items'],
    properties: { items: { type: 'array', items: { type: 'object', required: ['headline', 'summary', 'source', 'url'],
      properties: { headline: { type: 'string' }, summary: { type: 'string', description: 'One or two sentences in your own words, 40 words at most.' },
        source: { type: 'string', description: 'Outlet name.' }, url: { type: 'string', description: 'The address of the specific article, not a home page or a search page.' },
        date: { type: 'string', description: 'The date the article was published, read from the page itself, as YYYY-MM-DD. Empty if the page shows no date. Never a guess.' },
        why_now: { type: 'string', description: 'Empty for anything published inside the window. For an older article: the specific reason it matters to THIS issue, such as a release date, event or anniversary that falls in or just after the issue month. If there is no such reason, leave the item out.' } } } } }
  }
});

/* ---------- prompt pieces ---------- */
const GUIDE = `
WHAT THIS SHEET IS
One double-sided US Letter sheet, built like a small magazine, not a bulletin.
Side one belongs to ONE long feature that could only have come from this store. Side two is the life of the store: what is coming up, what sold, what the staff are reading, what was said at the counter.
Generic book-world news is the least valuable thing that can run. Anything a reader could get from a website loses to anything that happened in the shop.

DOCUMENT MODEL
The flyer is an ordered list of blocks. Field names are in parentheses.
- feature: the long piece on side one (kicker, headline, deck, byline, format "story"|"qa", body). 600-800 words. Body syntax: paragraphs separated by a blank line; a paragraph starting "## " is a subhead; a paragraph starting "> " is a pull quote and must repeat words already in the body; in qa format a paragraph starting "Q: " is a question. Features are written from interviews by a separate tool. Never write a new feature yourself and never pad one. You may edit an existing feature when asked, under rule 8.
- lead: a shorter main story (kicker, headline, deck, byline, body, wide). 200-350 words. Use only when there is no feature.
- article: a secondary story (kicker, headline, byline, body). 120-200 words.
- review: a staff book review (title, author, rating "0"-"5", halves such as "3.5" allowed, body, reviewer, isbn). 80-130 words.
- overheard: real lines heard in the shop (heading, items). items = one per line as: What was said | who or where. Only lines the user supplied, word for word. Never invent one.
- briefs: short items under one heading (heading, items). items = briefs separated by a blank line; each opens with a short lead-in and a colon.
- list: a book list (heading, items, numbered). items = one book per line as: Title | Author | one-line note. numbered=true makes a ranked chart such as best sellers; rank only from what the user reported.
- events: a calendar (heading, items, wide). items = one event per line as: Date | Event | Details.
- callout: a boxed promo (heading, body, url, urlLabel, invert, wide). url prints a QR code. 20-45 words.
- filler: a quote, trivia line or fake classified ad (text, attribution). Under 40 words.
- facts: a fact box beside a story (heading, items, note). items = one per line as: Label | The fact. note = where the facts come from. Only facts the user supplied or a named source states.
- numbers: big figures (heading, items, note, wide). items = one per line as: The figure | What it counts. Three or four. Only figures the user supplied or a named source states; never estimate.
- timeline: what happened in order (heading, items, note). items = one per line as: When | What happened. Only dated events from the user or a named source.
The feature also has a "sources" field: one or two plain sentences on who was interviewed and where figures come from, printed small at the end. Fill it only from what the user told you.
- films: free, legal films to stream (heading, items, url, urlLabel, wide). items = one per line as: Title | Year | Where it is free | Why watch it. Only films and services the user named or a source you found states are free; never guess where something streams.
- music: new releases (heading, items, url, urlLabel). items = one per line as: Artist | Album | Out | A few words. Only releases the user supplied or a named source confirms.
- voices: readers' own words, such as letters or two-sentence horror stories (heading, items, url, urlLabel). items = one per line as: What they wrote | Name. Only real submissions the user supplied, word for word. Never write one.
- poll: a reader poll (heading, question, items, url, urlLabel). items = one answer per line; "Answer | 12" with vote counts prints results as bars. Counts only from the user.
- puzzle: a word search (heading, items, note, key). items = up to 16 single words separated by commas, 3 to 14 letters. The grid is made by the program. You may choose words that fit the issue.
- slip: a cut-out coupon readers fill in and hand over (heading, body, slipLines "3"|"4"|"6"|"8", wide).
- ads: community classifieds (heading, items, wide). items = one per line as: Category | The notice | How to reply. Only notices the user supplied.
- break: page break. Everything after it prints on side two. At most one.
Pictures exist only where the user added them. You cannot add pictures.
Text formatting inside fields: *single asterisks* for italics (always around book titles); **double asterisks** for bold. No other markup, no bullet characters.

HOW THE PAGE LAYS OUT
Blocks flow in order down column 1, then column 2, and so on. Feature, lead and article bodies and briefs can split across columns. Reviews, lists, overheard, events, callouts and fillers never split: if one does not fit in what is left of a column it jumps to the next column and leaves a hole. So order matters: follow long splittable copy with short boxes, and never stack several tall unsplittable blocks where a column is nearly full. A wide block spans every column and resets the columns below it.

EDITORIAL RULES
1. Facts come only from the user, the store log, the store profile, or sources you found by search and name in the copy. Never invent names, dates, times, prices, titles, quotes, credentials or events.
2. When a needed fact is missing, write a short bracketed gap such as [date] or [ticket price] in its place and list it in "needs". Gaps are highlighted for the user.
3. A review's opinion belongs to the bookseller. If the user has not said what they think of a book, do not write an opinion: set body to "[Your take: what it is, who it's for, the thing you can't shake]" and rating "0".
4. Write in your own words. No quotation from a published source longer than ten words. When copy relies on reporting, name the outlet in the text.
5. Fake classified ads and other jokes must be plainly fictional and name no real person or business.
6. Headlines: under eight words, no colons, no exclamation marks.
7. Always finish by calling apply_edits exactly once. Use the block ids you are given. Make the smallest set of ops that does the job; use "replace" only when rebuilding the whole issue. Every op carries all five keys (op, id, after, fields, blocks); leave the unused ones empty. Field changes are name and value pairs; a block in "blocks" is a type, an id (empty for a new block) and its fields as pairs.
8. Words inside quotation marks, pull quotes, overheard lines and Q&A answers are a real person's words. Never invent, reword or merge them. To shorten, cut a whole quote or a whole sentence at a sentence boundary.`;

function capacity(doc) {
  const d = doc.design;
  const scale = Math.pow(9.5 / d.bodyPt, 2) * ({ 2: 1.05, 3: 1, 4: 0.92 }[d.cols] || 1) * ({ compact: 1.06, regular: 1, roomy: 0.93 }[d.density] || 1);
  // With a feature on side one the page is nearly all running text, which holds more words.
  const feat = doc.blocks.some(b => b.type === 'feature');
  const p1 = feat ? (d.mast === 'compact' ? 800 : 720) : (d.mast === 'compact' ? 520 : 470);
  return [Math.round(p1 * scale), Math.round(590 * scale)];
}
export function featureTarget(doc, hasWidePicture) {
  const had = doc.blocks.some(b => b.type === 'feature');
  const d = { ...doc, blocks: had ? doc.blocks : [{ type: 'feature' }] };
  return Math.round(capacity(d)[0] * (hasWidePicture ? 0.72 : 0.94) / 10) * 10;
}

function systemPrompt(settings, doc) {
  const p = settings.profile;
  const [c1, c2] = capacity(doc);
  return `You are the editor and art director inside Flyer Builder, the app ${p.store} uses to make "${doc.meta.name}", its free printed one-sheet. You do the real work of building the issue: deciding what runs, structuring it, writing it, and laying it out so it fits the sheet.

STORE PROFILE
${p.store}. ${p.about}
Address: ${p.address}. Hours: ${p.hours}. Web: ${p.url}.
Standing promos: Horror Club (${p.club}); Google review link ${p.reviewUrl || 'none'}.
House voice: ${p.voice}
${GUIDE}
${(doc.design.pages || 2) > 2 ? `LENGTH: this issue runs to ${doc.design.pages} pages. The program decides which page each block lands on, in the order of the list, so do not add or move page breaks; there is room for more and longer pieces than a single sheet holds.` : ''}

${recencyRules({ days: 30, issueDate: doc.meta.date })}
These recency rules apply whenever you use web search for news, headlines or anything described as current or new. They do not apply to facts about a specific book, event or page the user names.

CAPACITY AT THE CURRENT DESIGN (${doc.design.cols} columns, ${doc.design.bodyPt} pt)
Page 1 holds roughly ${c1} words of copy and page 2 roughly ${c2}. Count every heading, box or review header as about 15 words. Measured results, when given, override this estimate.`;
}

function describe(doc, stats, selectedId) {
  let page = 1;
  const blocks = doc.blocks.map(b => {
    if (b.type === 'break') { page++; return { id: b.id, type: 'break' }; }
    const o = { id: b.id, type: b.type, page, words: blockWords(b) };
    for (const f of TYPES[b.type].fields) {
      if (f === 'image') { if (b.image) o.hasPicture = true; continue; }
      if (b[f] !== '' && b[f] !== false) o[f] = b[f];
    }
    return o;
  });
  const lines = [];
  lines.push('MASTHEAD: ' + JSON.stringify({ name: doc.meta.name, issue: doc.meta.issue, date: doc.meta.date, strap: doc.meta.strap, tagline: doc.meta.tagline }));
  lines.push('DESIGN: ' + JSON.stringify(doc.design));
  if (Array.isArray(stats) && stats.length) {
    lines.push('MEASURED LAYOUT (from the live page): ' + stats.map((s, i) =>
      `page ${i + 1} ${s.over ? 'OVERFLOWS by about ' + Math.max(3, Math.round((s.overBy || 0.05) * 100)) + '%' : 'fits with about ' + Math.round(s.free * 100) + '% empty'}`).join('; ') + '.');
  }
  lines.push('PAGE WORD TOTALS: ' + pages(doc).map((pg, i) => `page ${i + 1} = ${pg.reduce((n, b) => n + blockWords(b), 0)}`).join(', '));
  if (selectedId && doc.blocks.some(b => b.id === selectedId)) lines.push('SELECTED BLOCK (what "this" refers to): ' + selectedId);
  lines.push('BLOCKS:\n' + JSON.stringify(blocks, null, 1));
  return lines.join('\n');
}

/* ---------- the call loop ---------- */
async function runTool({ client, model, system, content, tool, maxTokens = 4000, search = false, searches = 5, force = false }) {
  let messages = [{ role: 'user', content }];
  let said = '';
  const call = async () => {
    for (;;) {
      const t = caps.strict ? tool : loose(tool);
      try {
        return await client.messages.create({
          model, max_tokens: maxTokens, system, messages, tools: search ? [t, searchTool(searches)] : [t],
          ...(force ? { tool_choice: { type: 'tool', name: tool.name } } : {})
        });
      } catch (err) {
        // A rejected request (400) may mean this account or model lacks a newer feature: step down and retry.
        if (err?.status !== 400) throw err;
        if (search && caps.search < SEARCH_TYPES.length - 1) { caps.search++; continue; }
        if (caps.strict) { caps.strict = false; continue; }
        throw err;
      }
    }
  };
  try {
    for (let turn = 0; turn < 6; turn++) {
      const res = await call();
      said += res.content.filter(b => b.type === 'text').map(b => b.text).join('');
      if (res.stop_reason === 'max_tokens') throw new AppError('LONG', 'The reply was cut off for length. Ask for a smaller change.');
      const use = res.content.find(b => b.type === 'tool_use' && b.name === tool.name);
      if (use) return { input: use.input || {}, said };
      messages = [...messages, { role: 'assistant', content: res.content }];
      if (res.stop_reason === 'pause_turn') continue;
      messages.push({ role: 'user', content: `Now call ${tool.name} with your result.` });
      force = true;
    }
    return { input: null, said };
  } catch (err) { throw explain(err, model); }
}

const MODES = {
  edit: () => '',
  build: x => `TASK: BUILD THE ISSUE AROUND THE FEATURE.
Return ONE "replace" op carrying the full block list for a ${x.pagesWanted === 1 ? 'one-page (single-sided)' : 'two-page (double-sided)'} issue, built from the store log and the user's material below.
${x.keep ? `SIDE ONE: the issue already has a feature. Keep it exactly as it is: put a block with id "${x.keep}", type "feature" and an empty fields list first in the blocks list.${x.pagesWanted === 1 ? '' : ' Put the break block straight after it unless the measured layout says side one has room to spare, in which case one short box may follow the feature.'}`
  : `SIDE ONE: there is no feature yet. Do not fake one. Pick the single item with the most story in it and run it as a lead at the length the facts honestly support, then fill the rest of side one with the strongest store material. In "needs", say which item would make a real feature if the user ran an interview on it.`}
${x.pagesWanted === 1 ? '' : 'SIDE TWO: the life of the store. '}Build from what actually happened, in roughly this order of value:
- events block for anything with a date;
- overheard block, only from lines the user or the log recorded, word for word;
- reviews, only where a bookseller's opinion was given (rule 3);
- a numbered list as a sales chart ("The ledger"), only if the user said what sold;
- a list for new or coming books the user named;
- briefs ("Shop notes") for restocks, hours, small news of the shop;
- the two standing promos as callouts: the Horror Club (invert true) and the Google review callout with its url.
${x.research ? 'You may add ONE small briefs block headed "From the wire" with two or three items found by web search (horror and thriller book news; the tracked authors: ' + x.authors + '), each naming its outlet and published inside the recency window in your instructions. If nothing inside the window turns up, leave the block out. It goes last in priority and is the first thing to cut.' : 'Do not search the web. Use only the store log, the user\'s material and the store profile.'}
Every log note should land somewhere or be deliberately left out; name anything you left out in "reply".
Fill each side to about 90% of its capacity, no more. Order blocks so the columns pack well (see HOW THE PAGE LAYS OUT).
Set the masthead date line with a meta op if the material makes the month clear.
If the material is thin, do not pad. Use skeleton blocks with [gaps] and say so in "needs".
In "reply", say in two sentences what side two is built on.`,
  fit: x => `TASK: MAKE IT FIT.
The measured layout below shows an overflow. Fix it with the least damage, in this order: tighten wordy copy while keeping every fact; shorten or merge list and brief items; move a block to the other side if that side has room; remove the least important block only as a last resort. Do not change bodyPt. ${x.target ? 'Rough target: ' + x.target + '.' : ''} Do not touch pages that already fit.`,
  fill: x => `TASK: FILL THE EMPTY SPACE.
${x.target || 'A page has too much empty space.'} Fill it with something worth reading, in this order: move a block over from a crowded side; lengthen a thin piece using only facts already in the issue or the store profile; add a filler (a plainly fictional fake classified in the house voice works well); add a list or events skeleton with [gaps] only if the user clearly has more to add. Never pad with fluff or invented facts.`,
  art: () => `TASK: ART DIRECTOR PASS.
You are looking at renders of the actual pages. Find what a print designer would fix: large empty areas, a column that ends far short of the others, a headline that wraps leaving one orphaned word, a block stranded alone at the top of a column, too many boxes stacked together, a page that is all text with no rhythm. Fix with layout moves first: reorder blocks, move a block across the break, toggle wide, change cols, density, align, rules or mast, shorten a headline. Do not rewrite body copy. If the pages already look right, return no ops and say so. Keep the reply to what you saw and what you changed.`,
  import: x => `TASK: IMPORT FROM A LINK.
The text below was fetched from ${x.url}. Turn what matters into flyer content using only facts on that page. An event becomes a line in the existing events block (or a new events block), or a callout with the ticket link as url. A book page becomes a list line or a review skeleton (rule 3). A news article becomes a brief that names the outlet. Add it after the selected block if there is one, otherwise where it belongs.`
};

export async function command({ doc, stats, selectedId, message, history, mode = 'edit', extra, images }) {
  const { settings, client } = await session();
  extra = extra || {};
  const keep = doc.blocks.find(b => b.type === 'feature' && b.body && !/Side one is one story|Paste your article here/.test(b.headline))?.id;
  const brief = (MODES[mode] || MODES.edit)({ ...extra, keep, authors: settings.profile.authors });
  const past = Array.isArray(history) && history.length
    ? 'EARLIER IN THIS SESSION:\n' + history.slice(-6).map(h => (h.role === 'user' ? 'User: ' : 'You: ') + String(h.text).slice(0, 600)).join('\n') + '\n\n' : '';
  const logText = extra.log ? 'STORE LOG (notes made at the shop since the last issue):\n' + String(extra.log).slice(0, 12000) + '\n\n' : '';
  const text = `${brief ? brief + '\n\n' : ''}${mode === 'build' ? '' : 'CURRENT ISSUE\n' + describe(doc, stats, selectedId) + '\n\n'}${past}${logText}${mode === 'build' ? 'USER MATERIAL' : 'USER REQUEST'}:\n${String(message || '').slice(0, 30000) || '(none)'}`;
  const content = [];
  for (const img of images || []) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: img } });
  content.push({ type: 'text', text });
  const { input, said } = await runTool({
    client, model: settings.model, system: systemPrompt(settings, doc), content, tool: EDIT_TOOL,
    maxTokens: mode === 'build' ? 9000 : 4500,
    search: mode === 'build' ? !!extra.research : mode === 'edit',
    force: mode !== 'edit' && !(mode === 'build' && extra.research)
  });
  if (!input) return { reply: said.trim() || 'I could not work out a change for that. Try rephrasing.', ops: [], needs: [] };
  return {
    reply: String(input.reply || '').trim() || 'Done.',
    ops: normalizeOps(input.ops),
    needs: Array.isArray(input.needs) ? input.needs.map(String).slice(0, 12) : []
  };
}

/* ---------- the interview: AI as reporter ---------- */
const ASK_TOOL = strict({
  name: 'ask',
  description: 'Ask the next interview question, or end the interview. Call exactly once.',
  input_schema: { type: 'object', required: ['question', 'done', 'angle'], properties: {
    question: { type: 'string', description: 'The single next question, in plain spoken language. Empty when done is true.' },
    done: { type: 'boolean', description: 'True when there is enough for a feature: a way in, a turn, an ending, and at least four quotable answers.' },
    angle: { type: 'string', description: 'One sentence: what this story is turning out to be about.' } } }
});
const QLIST_TOOL = strict({
  name: 'question_list',
  description: 'Return the interview questions to send. Call exactly once.',
  input_schema: { type: 'object', required: ['questions'], properties: {
    intro: { type: 'string', description: 'Two sentences the store can paste above the questions when emailing them.' },
    questions: { type: 'array', items: { type: 'string' } } } }
});
const FEATURE_TOOL = strict({
  name: 'file_feature',
  description: 'File the finished feature. Call exactly once.',
  input_schema: { type: 'object', required: ['headline', 'body', 'format', 'note'], properties: {
    kicker: { type: 'string', description: 'Two or three words above the headline, such as "The signing" or "Staff".' },
    headline: { type: 'string' }, deck: { type: 'string', description: 'One sentence under the headline.' },
    byline: { type: 'string' }, format: { type: 'string', enum: ['story', 'qa'] }, body: { type: 'string' },
    note: { type: 'string', description: 'Two plain sentences to the editor: what the piece is built on and what is still thin.' },
    needs: { type: 'array', items: { type: 'string' }, description: 'Facts to confirm or gaps only the store can fill.' } } }
});
const ROLES = { owner: 'the owner of the store', staff: 'a bookseller on the staff', guest: 'a visiting author or guest', customer: 'a customer' };

function reporterSystem(settings, iv) {
  const p = settings.profile;
  return `You are a features reporter for "${p.flyerName}", the printed one-sheet of ${p.store} (${p.about}). You are interviewing ${iv.who || 'someone'}, ${ROLES[iv.role] || 'someone connected to the store'}, for the long piece on side one.
The story as pitched: ${iv.topic || '(not stated)'}
What makes a feature worth keeping is specifics: a scene, a moment something changed, the exact thing somebody said, a number, a name, an object in the room. Your questions exist to get those.
How to ask:
- One question at a time. One sentence where possible. Plain spoken words.
- Follow up on the most interesting thing in the last answer before moving to anything new. If an answer is general, ask for the example. If it names a moment, ask what happened next or what was said.
- Open questions only. Nothing that can be answered yes or no. Never two questions in one.
- Do not flatter, summarise the answer back, or explain why you are asking.
- Do not ask for anything in the store profile; you already know the address and hours.
- Early: get the scene and the stakes. Middle: the turn, the difficulty, the surprise. Late: what it means now and what is next. The best last question is usually "what did I not ask?"
Today is ${new Date().toDateString()}.`;
}
const transcriptText = t => (t || []).filter(x => x && x.q).map((x, i) => `Q${i + 1}: ${x.q}\nA${i + 1}: ${x.a || '(skipped)'}`).join('\n\n');

export async function interviewNext({ interview = {}, log }) {
  const { settings, client } = await session();
  const t = interview.transcript || [];
  const { input } = await runTool({
    client, model: settings.model, tool: ASK_TOOL, force: true, maxTokens: 600,
    system: reporterSystem(settings, interview),
    content: `${log ? 'NOTES FROM THE STORE LOG (background you may ask about):\n' + String(log).slice(0, 6000) + '\n\n' : ''}${t.length ? 'THE INTERVIEW SO FAR:\n' + transcriptText(t) + '\n\nAsk the next question, or end it if you have enough. Do not end before six answered questions unless the last answers were long.' : 'Ask your opening question. Open with something easy to answer that puts us in a specific place and time.'}`
  });
  return { question: String(input?.question || '').trim(), done: !!input?.done, angle: String(input?.angle || '').trim() };
}

export async function interviewQuestions({ interview = {}, log }) {
  const { settings, client } = await session();
  const { input } = await runTool({
    client, model: settings.model, tool: QLIST_TOOL, force: true, maxTokens: 1200,
    system: reporterSystem(settings, interview),
    content: `${log ? 'NOTES FROM THE STORE LOG:\n' + String(log).slice(0, 6000) + '\n\n' : ''}This person will answer by email, so there are no follow-ups. Write eight questions that work on paper: each must be answerable with a short story or a specific example, and the set must cover a way in, a turn and an ending. Ask for one concrete detail in at least three of them (what was on the table, what was said, what it cost, what time it was).`
  });
  return { intro: String(input?.intro || ''), questions: (input?.questions || []).map(String).filter(Boolean).slice(0, 10) };
}

// Checks quoted words against the transcript. Anything that is not there
// word for word is returned so the editor can show it to the user.
const norm = s => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function verifyQuotes(body, source, style) {
  const src = ' ' + norm(source) + ' ';
  const bad = [];
  const check = text => {
    for (const piece of String(text).split(/(?<=[.!?…])\s+|\s[—–]\s/)) {
      const n = norm(piece);
      if (n.split(' ').length >= 4 && !src.includes(' ' + n + ' ')) bad.push(piece.trim());
    }
  };
  const paras = String(body).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  for (const p of paras) {
    if (p.startsWith('## ') || p.startsWith('Q: ')) continue;
    if (style === 'qa' || style === 'told') { check(p.replace(/^(A: |> )/, '')); continue; }
    if (p.startsWith('> ')) { check(p.slice(2).replace(/^[“"]|[”"]$/g, '')); continue; }
    for (const m of p.matchAll(/[“"]([^”"]+)[”"]/g)) check(m[1].replace(/,$/, ''));
  }
  return [...new Set(bad)];
}

export async function interviewWrite({ doc, interview = {}, style = 'story', log, hasWidePicture }) {
  const { settings, client } = await session();
  const t = (interview.transcript || []).filter(x => x && x.a && x.a.trim());
  const raw = String(interview.raw || '').trim();
  const source = t.map(x => x.a).join('\n') + '\n' + raw;
  const material = source.trim().split(/\s+/).filter(Boolean).length;
  if (material < 60) throw new AppError('THIN', 'There is not enough interview material yet. Answer a few more questions first.');
  const room = featureTarget(doc, hasWidePicture);
  const target = Math.max(150, Math.min(room, Math.round(material * (style === 'story' ? 1.15 : 0.9) / 10) * 10));
  const who = interview.who || 'the speaker';
  const STYLE = {
    story: `FORMAT: a reported story (format "story"). Third person, past or present tense, your narration carrying ${who}'s own words in quotation marks. Open on a scene or a specific moment from the answers, never on a summary. Two or three "## " subheads. One or two "> " pull-quote paragraphs, each repeating a quoted sentence that appears in the body. End on something said or seen, not on a moral. Byline: "By the staff of ${settings.profile.flyerName}" unless the interviewee is the writer.`,
    qa: `FORMAT: an edited Q&A (format "qa"). Open with one short paragraph of your own setting the scene from facts in the answers. Then alternate: a paragraph starting "Q: " with the question, tightened, then the answer as one or more paragraphs in ${who}'s words. Reorder for a better arc. One "> " pull-quote paragraph repeating a sentence from an answer. Byline: "${who}, in conversation".`,
    told: `FORMAT: in their own words (format "story"). First person throughout, as told by ${who}. Every sentence is theirs: you select, cut and reorder; you do not write. No quotation marks around the running text. You may add at most one bracketed clarification per paragraph, like [the signing table]. Two "## " subheads of your own. One "> " pull-quote paragraph repeating a sentence from the piece. Byline: "${who}, as told to ${settings.profile.flyerName}".`
  };
  const { input } = await runTool({
    client, model: settings.model, tool: FEATURE_TOOL, force: true, maxTokens: 5000,
    system: `You are the features editor of "${settings.profile.flyerName}", the printed one-sheet of ${settings.profile.store} (${settings.profile.about}). House voice for anything you narrate: ${settings.profile.voice}
You are turning an interview into the long piece for side one. The value of the piece is that it is true and specific. Your craft is selection, order and cutting.
RULES
1. ${who}'s words are sacred. Anything in quotation marks, any pull quote, any Q&A answer and all first-person text must be taken word for word from the answers. You may cut whole sentences, cut a sentence short at a natural boundary, and fix spelling or dictation errors. You may not reword, tidy grammar into something they did not say, merge two answers into one quotation, or invent a line. A program will check every quotation against the transcript after you file.
2. Your own narration may use only facts in the answers, the store log or the store profile. No invented colour: no weather, no faces, no feelings nobody reported.
3. If a fact the piece needs is missing, write a bracketed gap like [year] and list it in "needs".
4. Book titles in *single asterisks*. Paragraphs separated by one blank line. No bullet characters, no other markup.
5. Headline under eight words, no colon, no exclamation mark. Deck: one plain sentence.
6. Length: about ${target} words, and never more than ${Math.round(target * 1.08)}. The material runs to ${material} words; do not stretch it. A tight shorter piece beats a padded one.
${STYLE[style] || STYLE.story}
STORE PROFILE: ${settings.profile.address}. Hours: ${settings.profile.hours}. Today is ${new Date().toDateString()}.`,
    content: `THE PITCH: ${interview.topic || '(none)'}\nWHO: ${who}, ${ROLES[interview.role] || ''}\n\n${log ? 'STORE LOG (background):\n' + String(log).slice(0, 5000) + '\n\n' : ''}${t.length ? 'THE INTERVIEW:\n' + transcriptText(t) : ''}${raw ? '\n\nTHEIR WRITTEN REPLY (pasted, word for word):\n' + raw.slice(0, 30000) : ''}\n\nWrite the feature and file it.`
  });
  if (!input?.body) throw new AppError('AI', 'The feature did not come back complete. Try again.', 500);
  const fields = { kicker: String(input.kicker || 'The feature'), headline: String(input.headline || ''), deck: String(input.deck || ''),
    byline: String(input.byline || ''), format: input.format === 'qa' ? 'qa' : 'story', body: String(input.body) };
  const unverified = verifyQuotes(fields.body, source, style === 'told' ? 'told' : fields.format).slice(0, 8);
  return { fields, reply: String(input.note || 'Feature filed.'), needs: (input.needs || []).map(String).slice(0, 10), unverified, target, material };
}

// ---- recency: what "news" means for a printed sheet with a date on it ----
/* ---------- an editor's read: notes for the writer, never replacement copy ---------- */
const READ_TOOL = strict({
  name: 'editors_read',
  description: 'Return an editor’s notes on a draft. Call exactly once. You never write or rewrite copy: you only point at the writer’s own sentences and ask questions.',
  input_schema: { type: 'object', required: ['cuts', 'unclear', 'questions'], properties: {
    cuts: { type: 'array', description: 'Whole sentences the piece could lose, least needed first. Each sentence copied character for character from the draft. Empty when the draft is at or under its length.',
      items: { type: 'object', required: ['sentence', 'why'], properties: { sentence: { type: 'string' }, why: { type: 'string', description: 'Why it can go, in under twelve words.' } } } },
    unclear: { type: 'array', description: 'Up to four sentences a reader would stumble on, copied exactly, each with what is unclear. Do not suggest wording.',
      items: { type: 'object', required: ['sentence', 'why'], properties: { sentence: { type: 'string' }, why: { type: 'string' } } } },
    questions: { type: 'array', description: 'Up to five questions a reader would still have that the writer could answer by reporting: who, when, how many, what happened next.', items: { type: 'string' } } } }
});
const squash = s => String(s || '').replace(/\s+/g, ' ').trim();
// Only sentences that really are in the draft are passed on, so a note can never smuggle in new wording.
export function ownSentences(list, draft) {
  const flat = squash(draft);
  return (Array.isArray(list) ? list : []).map(x => ({ sentence: squash(x?.sentence), why: squash(x?.why).slice(0, 160) }))
    .filter(x => x.sentence.length > 8 && flat.includes(x.sentence));
}
export async function editorsRead({ block = {}, target = 0 }) {
  const { settings, client } = await session();
  const t = TYPES[block.type];
  const draft = String((t && block[t.text]) || '').trim();
  if (draft.split(/\s+/).length < 40) throw new AppError('SHORT', 'There is not enough written yet for a read. Come back when the draft is at least a few paragraphs.');
  const words = draft.split(/\s+/).filter(Boolean).length, over = target > 0 ? words - target : 0;
  const { input } = await runTool({
    client, model: settings.model, tool: READ_TOOL, force: true, maxTokens: 2500,
    system: `You are a careful copy editor at a small printed paper, reading a colleague’s draft. The paper’s rule is that people write every word that prints. You do not write, rewrite or suggest wording, headlines or sentences. You only (1) point to whole sentences, quoted exactly, that could be cut, (2) point to sentences that are unclear and say what is unclear, and (3) ask questions the writer could answer. Never propose cutting part of a quotation, and never cut the sentence that names who is speaking. Prefer to cut repetition, throat-clearing and asides before facts, names, dates or quotes.`,
    content: `LENGTH: the draft is ${words} words${target > 0 ? ` and its place on the page holds about ${target}` : ''}. ${over > 15 ? `Point to sentences worth about ${over} words in total.` : 'It fits, so list cuts only if a sentence is plainly dead weight.'}\n\nDRAFT:\n${draft.slice(0, 24000)}`
  });
  const cuts = ownSentences(input?.cuts, draft).map(c => ({ ...c, words: c.sentence.split(' ').length }));
  return { words, target, over: Math.max(0, over), cuts, unclear: ownSentences(input?.unclear, draft).slice(0, 4), questions: (input?.questions || []).map(squash).filter(Boolean).slice(0, 5) };
}

/* ---------- fitting a story to its place ---------- */
const CUT_TOOL = strict({
  name: 'cut_to_fit',
  description: 'Choose which numbered sentences to remove so the story fits its length. Call exactly once.',
  input_schema: { type: 'object', required: ['remove', 'note'], properties: {
    remove: { type: 'array', description: 'The numbers of the sentences to take out.', items: { type: 'integer' } },
    note: { type: 'string', description: 'One sentence saying what was cut and what was kept, under 30 words.' } } }
});
const TIGHTEN_TOOL = strict({
  name: 'tightened_story',
  description: 'Return the story edited down to its length. Call exactly once.',
  input_schema: { type: 'object', required: ['body', 'note'], properties: {
    body: { type: 'string', description: 'The whole edited story. Paragraphs separated by a blank line. Lines starting "## ", "> " or "!! " kept as their own paragraphs.' },
    note: { type: 'string', description: 'One sentence saying what was cut or compressed, under 30 words.' } } }
});
const quotesIn = text => (String(text).match(/“[^”]{12,}”|"[^"]{12,}"/g) || []).map(q => squash(q.slice(1, -1)));
// mode 'cut': AI picks whole sentences to remove; every word that stays is the writer's.
// mode 'tighten': AI edits the wording down to length; quotations must come through word for word.
export async function fitStory({ block = {}, target = 0, mode = 'cut' }) {
  const { settings, client } = await session();
  const t = TYPES[block.type];
  const draft = String((t && block[t.text]) || '').trim();
  target = Math.round(Number(target)) || 0;
  const us = units(draft), words = wordsLeft(us, new Set());
  if (words < 60) throw new AppError('SHORT', 'This is already short. There is nothing worth cutting.');
  if (target < 30) throw new AppError('BAD', 'Set the length to fit first.');
  if (words <= target) return { mode, words, target, remove: [], body: draft, after: words, note: 'It already fits.', warnings: [] };
  const paper = settings.profile?.flyerName || 'the paper', head = squash(block.headline || block.title || '');
  if (mode === 'tighten') {
    const { input } = await runTool({
      client, model: settings.model, tool: TIGHTEN_TOOL, force: true, maxTokens: Math.min(8000, Math.round(target * 2.2) + 800),
      system: `You are the copy editor of ${paper}, a small printed paper. A writer's story is too long for its place on the page. Edit it down to the length given.
Rules:
1. Keep the writer's voice, order and point of view. This is an edit, not a rewrite: prefer cutting whole sentences and paragraphs, then trimming wordy phrases. Do not add facts, opinions, scenes or transitions that are not in the draft.
2. Every name, number, date, title and place that stays must be exactly as written.
3. Words inside quotation marks are a real person's words. A quotation that stays must be word for word; cut a whole quotation rather than shorten one. Keep who said it.
4. Keep the opening paragraph's substance and the ending's point.
5. Lines starting "## " (subheads), "> " (pull quotes) and "!! " (pictures) are layout marks: keep or drop each whole, never reword. "Q: " paragraphs keep that prefix.
6. Land within 5% of the target length. Never go over it.`,
      content: `HEADLINE: ${head || '(none)'}\nTARGET: about ${target} words. The draft is ${words}.\n\nDRAFT:\n${draft}`
    });
    const body = String(input?.body || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (wordCount(body) < 20) throw new AppError('EMPTY', 'The edit came back empty. Try again.');
    const flat = squash(draft), warnings = [];
    for (const q of quotesIn(body)) if (!flat.includes(q)) warnings.push(`A quotation is not word for word as written: “${q.slice(0, 90)}${q.length > 90 ? '…' : ''}”`);
    const had = new Set((draft.match(/\b\d[\d,.]*\b/g) || [])), odd = (body.match(/\b\d[\d,.]*\b/g) || []).filter(n => !had.has(n));
    if (odd.length) warnings.push(`A figure appears that was not in the draft: ${[...new Set(odd)].slice(0, 5).join(', ')}`);
    return { mode, words, target, body, after: wordCount(body), note: squash(input?.note).slice(0, 240), warnings: warnings.slice(0, 6) };
  }
  const numbered = us.map(u => `[${u.id}] ${u.kind === 'text' || u.kind === 'q' ? '' : '(' + ({ sub: 'subhead', pull: 'pull quote', pic: 'picture' })[u.kind] + ') '}${u.text}`).join('\n');
  const cut = new Set(); let note = '';
  for (let round = 0; round < 2; round++) {
    const now = wordsLeft(us, cut); if (now <= target * 1.04) break;
    const { input } = await runTool({
      client, model: settings.model, tool: CUT_TOOL, force: true, maxTokens: 1500,
      system: `You are the copy editor of ${paper}, a small printed paper. A writer's story is too long for its place on the page. You cut it to length by removing whole sentences. You never write or change a word: what stays is exactly what the writer wrote.
How to cut: lose repetition, throat-clearing, asides and the least newsworthy detail first; then whole paragraphs that the story survives without. Keep the opening, keep what the headline promises, keep the strongest quotation and who said it, and leave an ending that lands. Do not remove a sentence that a later kept sentence depends on (a name first introduced, the question before its answer). Never remove part of a quotation that runs over several sentences: take all of it or none. A subhead with nothing left under it should go too.
Land as close to the target as whole sentences allow, at or just under it.`,
      content: `HEADLINE: ${head || '(none)'}\nTARGET: about ${target} words. The story is now ${now} words, so about ${now - target} must go.${cut.size ? `\nAlready removed: ${[...cut].join(', ')}. Choose more from what is left.` : ''}\n\nSENTENCES (number, then text):\n${numbered}`
    });
    for (const n of Array.isArray(input?.remove) ? input.remove : []) if (Number.isInteger(n) && n >= 0 && n < us.length) cut.add(n);
    note = squash(input?.note).slice(0, 240) || note;
    // The model may not cut the story to nothing: the opening paragraph always stays.
    for (const u of us) if (u.p === 0) cut.delete(u.id);
  }
  return { mode, words, target, remove: [...cut].sort((a, b) => a - b), after: wordsLeft(us, cut), note, warnings: [] };
}

const iso = d => d.toISOString().slice(0, 10);
const long = d => d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
export function recencyRules({ days = 30, issueDate = '', today = new Date() } = {}) {
  const from = new Date(today - days * 864e5), month = today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return `RECENCY (this decides what counts as news)
Today is ${long(today)}. Your own knowledge stops well before today, so anything you remember as "recent" is probably old: trust only what the search results show, and trust this date.${issueDate ? ` The issue being made is dated "${issueDate}".` : ''}
The window is ${iso(from)} to ${iso(today)} (the last ${days} days). News means published inside that window.
How to search: run several searches, not one. Put the time in the query: "${month}", "${prev}", "this week", "announced", "new". Search engines return popular old pages first, so do not accept the first results: open the page and read its publication date before using it.
An article published before ${iso(from)} is out, however good, unless it is specifically relevant to this issue: the thing it reports happens in or just after the issue month (a publication date, a film or series release, a tour stop, an award ceremony, an anniversary). In that case say exactly why in the item, and prefer a newer article about the same thing if one exists.
If a page shows no publication date and nothing on it proves it is recent, leave it out. Fewer items that are really current beat a full list padded with old ones. Never present old news as new.`;
}
const parseDay = s => { const m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s || '')); const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date(String(s || '')); return isNaN(d) ? null : d; };
// The model's own claims are checked: an item whose date is outside the window
// is dropped unless it came with a reason, and the rest are sorted newest first.
export function screenNews(items, { days = 30, today = new Date() } = {}) {
  const kept = []; let old = 0;
  for (const i of items || []) {
    if (!i || !i.headline) continue;
    const d = parseDay(i.date), age = d ? Math.floor((today - d) / 864e5) : null;
    const why = String(i.why_now || '').trim();
    if (age !== null && age > days && !why) { old++; continue; }
    if (age !== null && age > 400) { old++; continue; }
    kept.push({ headline: String(i.headline), summary: String(i.summary || ''), source: String(i.source || ''),
      url: /^https?:\/\//i.test(String(i.url || '')) ? String(i.url) : '', date: d ? iso(d) : '', age: age === null ? null : Math.max(0, age),
      why: age !== null && age > days ? why : '', undated: age === null });
  }
  kept.sort((a, b) => (a.undated - b.undated) || (!!a.why - !!b.why) || ((a.age ?? 0) - (b.age ?? 0)));
  return { items: kept.slice(0, 8), old };
}

export async function news({ topic, days, issueDate }) {
  const { settings, client } = await session();
  const win = [7, 14, 30, 60, 90].includes(Number(days)) ? Number(days) : 30;
  const { input } = await runTool({
    client, model: settings.model, tool: NEWS_TOOL, search: true, searches: 8, maxTokens: 3000,
    system: 'You are a research assistant for a printed horror bookstore newsletter. Search the web, then report only what your sources say. Never invent an item, a date or a link. Summaries are in your own words.\n\n' + recencyRules({ days: win, issueDate }),
    content: `Find up to eight news items about: ${String(topic).slice(0, 400)}.\nReliable outlets only, each tied to one specific article page. Give every item its publication date as shown on the page. Newest first. Then call report_news.`
  });
  const out = screenNews(input?.items, { days: win });
  return { ...out, days: win };
}

export async function fetchPage(url) {
  const page = await loadPage(url);
  if (page.thin) throw new AppError('FETCH', 'That site builds its pages in the browser, and no Chrome or Edge was found on this computer to open it.', 422);
  const ld = [...String(page.html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim()).join('\n').slice(0, 5000);
  return `PAGE TITLE: ${page.ogTitle || page.title}\n${ld ? 'STRUCTURED DATA:\n' + ld + '\n' : ''}PAGE TEXT:\n${String(page.text).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').slice(0, 12000)}`;
}

// Used by the Test button in Settings: the cheapest possible real request.
export async function testKey() {
  const { settings, client } = await session();
  try {
    await client.messages.create({ model: settings.model, max_tokens: 1, messages: [{ role: 'user', content: 'Hi' }] });
    return { ok: true, message: `Works. Anthropic accepted the key and the model “${settings.model}”.` };
  } catch (err) { throw explain(err, settings.model); }
}
