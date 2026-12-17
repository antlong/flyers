import { create } from 'zustand';
import { applyOps, makeBlock, blockWords, blockHasGap, pages, uid, TYPES, syncProfile, SEED } from '@shared/blocks.js';
import { parseArticle, bodyWords, photos } from '@shared/article.js';
import { api } from './api.js';
import { measure, measureBlocks, nextFrame } from './paper/measure.js';
import { targetOf, paperOf } from '@shared/blocks.js';
import { runLayout, fitReport } from './layout.js';

let paperEl = null;
export const setPaperEl = el => { paperEl = el; };
let measureEl = null;
export const setMeasureEl = el => { measureEl = el; };
let layouting = false, layoutTimer = null, lastLayout = null;
const SIZES = [8.5, 8.75, 9, 9.25, 9.5, 9.75, 10];
// When side two is over at the smallest text, blocks are held back in this order.
const HOLD_ORDER = ['filler', 'music', 'films', 'briefs', 'list', 'puzzle', 'article', 'review', 'timeline', 'overheard', 'voices', 'art', 'numbers', 'facts', 'poll', 'events', 'lead', 'slip', 'callout', 'ads'];
const PLACEHOLDER = /^(Paste your article here|Side one is one story|Tell the editor what goes in this issue|Headline)$/;
let saveTimer = null;
let inflight = null;
let toastTimer = null;
let ivTimer = null;
const fmtDay = at => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const logText = entries => entries.map(e => `- [${fmtDay(e.at)}] ${e.text || '(picture, no note)'}${e.image ? ' (has a picture)' : ''}`).join('\n');
export const BLANK_INTERVIEW = { topic: '', who: '', role: 'owner', mode: 'live', transcript: [], pending: '', angle: '', done: false, questions: [], intro: '', raw: '' };

let profileTimer = null, profileFrom = null;
const WATCH_HEADING = 'New from authors we follow';
// The version of the open issue this window last saw on the server; a save made from an older one is refused.
let rev, force = false;
export const useApp = create((set, get) => ({
  phase: 'loading', error: '',
  settings: null, browser: false, desktop: false, issues: [], user: null, conflict: '',
  doc: null, selectedId: null,
  past: [], future: [], coalesce: { key: null, at: 0 }, group: 0, groupPushed: false,
  stats: [], saveState: 'saved',
  busy: null, chat: [], news: { label: '', items: [] }, newsDays: 30,
  dialog: null, toast: '', guides: false, zoom: 'width', panel: 'assistant',
  watch: null, watchBusy: false, watchError: '', update: null,
  proof: null, proofBusy: false, artFor: null, printed: null,
  log: [], interview: { ...BLANK_INTERVIEW }, asking: false, trial: null, layoutInfo: null, layoutBusy: false,
  deskFor: null, read: null, readBusy: false, foldQr: [],

  /* ---------- boot and issue library ---------- */
  async init() {
    try {
      const s = await api.state();
      set({ settings: s.settings, issues: s.issues, browser: s.browser, desktop: !!s.desktop, user: s.user || null, log: await api.log() });
      await get().open(s.issues[0].id);
      set({ phase: 'ready' });
      window.__acceptWord = w => get().acceptWord(w);
      get().loadWatch();
      api.update().then(u => set({ update: u })).catch(() => {});
    } catch (e) { set({ phase: 'error', error: e.message }); }
  },
  async open(id) {
    await get().flush();
    const doc = await api.issue(id);
    const iv = await api.interview(id).catch(() => ({}));
    set({ interview: { ...BLANK_INTERVIEW, ...iv } });
    rev = doc.updatedAt;
    set({ doc, selectedId: null, past: [], future: [], stats: [], chat: [], saveState: 'saved', layoutInfo: null, conflict: '' });
  },
  // Someone else saved first. Either take theirs, or put this window's copy on top (theirs stays in Earlier versions).
  async takeTheirs() { const id = get().doc.id; set({ saveState: 'saved' }); await get().open(id); await get().refreshIssues(); },
  keepMine() { force = true; set({ saveState: 'dirty', conflict: '' }); return get().flush(); },
  async refreshIssues() { set({ issues: await api.issues() }); },
  async createIssue(kind) {
    await get().flush();
    const from = kind === 'next' || kind === 'copy' ? get().doc.id : undefined;
    const doc = await api.create(kind, from);
    await get().refreshIssues();
    await get().open(doc.id);
    get().say(kind === 'next' ? `Now editing No. ${doc.meta.issue}, dated ${doc.meta.date}. Last issue’s copy is cleared and the standing blocks are kept${doc.rolled?.length ? '; ' + doc.rolled.join('; ') : ''}. Press “Refresh from sources” in the Outline to fill the calendar and lists.` : 'New issue created.');
  },
  async deleteIssue() {
    const { doc, issues } = get();
    if (issues.length < 2) { get().say('This is the only issue. Create another before deleting it.'); return; }
    clearTimeout(saveTimer); set({ saveState: 'saved' });
    await api.remove(doc.id);
    await get().refreshIssues();
    await get().open(get().issues[0].id);
  },

  /* ---------- editing with undo ---------- */
  change(fn, key) {
    const { doc, past, coalesce, group, groupPushed } = get();
    const next = fn(doc);
    if (!next || next === doc) return;
    const now = Date.now();
    const merge = group > 0 ? groupPushed : !!key && coalesce.key === key && now - coalesce.at < 1500;
    set({ doc: next, past: merge ? past : [...past.slice(-59), doc], future: [], coalesce: { key: key || null, at: now },
      groupPushed: group > 0 ? true : groupPushed, saveState: 'dirty' });
    clearTimeout(saveTimer); saveTimer = setTimeout(() => get().flush(), 600);
  },
  beginGroup() { const g = get().group; set({ group: g + 1, groupPushed: g > 0 ? get().groupPushed : false }); },
  endGroup() { set({ group: Math.max(0, get().group - 1), coalesce: { key: null, at: 0 } }); },
  undo() {
    const { past, future, doc } = get(); if (!past.length) return;
    set({ doc: past[past.length - 1], past: past.slice(0, -1), future: [doc, ...future], coalesce: { key: null, at: 0 }, saveState: 'dirty' });
    clearTimeout(saveTimer); saveTimer = setTimeout(() => get().flush(), 600);
  },
  redo() {
    const { past, future, doc } = get(); if (!future.length) return;
    set({ doc: future[0], past: [...past, doc], future: future.slice(1), coalesce: { key: null, at: 0 }, saveState: 'dirty' });
    clearTimeout(saveTimer); saveTimer = setTimeout(() => get().flush(), 600);
  },
  flush() {
    clearTimeout(saveTimer);
    if (inflight) return inflight;
    if (get().user?.role === 'viewer') { set({ saveState: 'saved' }); return Promise.resolve(); }   // a viewer's changes stay in their own window
    if (get().saveState !== 'dirty') return Promise.resolve();
    inflight = (async () => {
      try {
        // Keep saving until what is on disk matches what is on screen.
        while (get().saveState === 'dirty') {
          const doc = get().doc;
          set({ saveState: 'saving' });
          const r = await api.save(doc, rev, force);
          rev = r.updatedAt; force = false;
          set({ saveState: get().doc === doc ? 'saved' : 'dirty', conflict: '' });
        }
      } catch (e) { set(e.code === 'CONFLICT' ? { saveState: 'conflict', conflict: e.message } : { saveState: 'error' }); }
      finally { inflight = null; }
    })();
    return inflight;
  },

  select(id) { set(id ? { selectedId: id, panel: 'block' } : { selectedId: null }); },
  updateBlock(id, patch) {
    get().change(d => ({ ...d, blocks: d.blocks.map(b => b.id === id ? { ...b, ...patch } : b) }), 'b:' + id + ':' + Object.keys(patch).join());
  },
  setDesign(patch) { get().change(d => ({ ...d, design: { ...d.design, ...patch } }), 'd:' + Object.keys(patch).join()); },
  setMeta(patch) { get().change(d => ({ ...d, meta: { ...d.meta, ...patch } }), 'm:' + Object.keys(patch).join()); },
  addBlock(type, props) {
    const submit = get().settings.profile.submitUrl || '';
    const seed = SEED[type] ? { ...SEED[type], ...(submit && (type === 'voices' || type === 'poll') ? { url: submit } : {}) } : null;
    const nb = makeBlock(type, props || seed || (type === 'lead' || type === 'article' ? { headline: 'Headline' } : {}));
    if (!nb) return;
    const sel = get().selectedId;
    get().change(d => {
      const i = d.blocks.findIndex(b => b.id === sel);
      const blocks = d.blocks.slice(); blocks.splice(i < 0 ? blocks.length : i + 1, 0, nb);
      return applyOps({ ...d, blocks }, []).doc;
    });
    if (type !== 'break') set({ selectedId: nb.id });
  },
  removeBlock(id) {
    get().change(d => applyOps({ ...d, blocks: d.blocks.filter(b => b.id !== id) }, []).doc);
    if (get().selectedId === id) set({ selectedId: null });
  },
  duplicateBlock(id) {
    const nid = uid();
    get().change(d => { const i = d.blocks.findIndex(b => b.id === id); if (i < 0) return d;
      const blocks = d.blocks.slice(); blocks.splice(i + 1, 0, { ...d.blocks[i], id: nid }); return { ...d, blocks }; });
    set({ selectedId: nid });
  },
  moveBlock(id, overId) {
    get().change(d => {
      const from = d.blocks.findIndex(b => b.id === id), to = d.blocks.findIndex(b => b.id === overId);
      if (from < 0 || to < 0 || from === to) return d;
      const blocks = d.blocks.slice(); const [m] = blocks.splice(from, 1); blocks.splice(to, 0, m);
      return applyOps({ ...d, blocks }, []).doc;
    });
  },

  /* ---------- layout measurement ---------- */
  remeasure() {
    const doc = get().doc; if (!doc || !paperEl) return get().stats;
    const st = measure(paperEl, doc.design.cols);
    const old = get().stats;
    if (st.length !== old.length || st.some((s, i) => s.over !== old[i].over || Math.abs(s.free - old[i].free) > 0.004 || Math.abs(s.overBy - old[i].overBy) > 0.004)) set({ stats: st });
    // A big sheet is often folded in half: a QR code lying across the crease may not scan.
    const fold = [];
    if (paperOf(doc.design).fold) [...paperEl.querySelectorAll('.page')].forEach((pg, i) => {
      const r = pg.getBoundingClientRect(), mid = r.top + r.height / 2, pad = r.height * 0.006;
      for (const q of pg.querySelectorAll('.qr')) { const c = q.getBoundingClientRect(); if (c.top < mid + pad && c.bottom > mid - pad) { const id = q.closest('[data-bid]')?.dataset.bid; if (id) fold.push({ id, page: i }); } }
    });
    if (JSON.stringify(fold) !== JSON.stringify(get().foldQr)) set({ foldQr: fold });
    return st;
  },
  async layout() { await nextFrame(); if (document.fonts?.ready) await document.fonts.ready; await nextFrame(); return get().remeasure(); },

  /* ---------- messages ---------- */
  say(text) { clearTimeout(toastTimer); set({ toast: text }); toastTimer = setTimeout(() => set({ toast: '' }), 7000); },
  post(msg) { set({ chat: [...get().chat, { id: uid(), ...msg }] }); },
  fail(e) {
    get().post({ role: 'error', text: e.message }); get().say(e.message);
    if (['NO_KEY', 'BAD_KEY', 'BAD_MODEL'].includes(e.code)) set({ dialog: 'settings' });
  },

  /* ---------- AI plumbing ---------- */
  // One round trip: send the live document and its measured layout, apply what comes back.
  async callAI(mode, message, extra, viaArt) {
    const s = get();
    const payload = { doc: s.doc, stats: s.stats, selectedId: s.selectedId, message, mode, extra,
      history: s.chat.filter(c => c.role !== 'error').slice(-6).map(c => ({ role: c.role, text: c.text })) };
    const res = viaArt ? await api.art({ doc: s.doc, stats: s.stats })
      : mode === 'import' ? await api.importUrl({ url: extra.url, doc: s.doc, stats: s.stats, selectedId: s.selectedId })
      : await api.command(payload);
    let applied = 0;
    if (res.ops?.length) get().change(d => { const r = applyOps(d, res.ops); applied = r.applied; return r.doc; });
    return { ...res, applied };
  },

  // Largest text size at which every page fits (within sane print limits).
  /* ---------- automatic layout: no AI, only measuring ---------- */
  // Renders a trial copy of the issue off screen and reads back whether it fits.
  async measureTrial(T) {
    if (window.__TRACE) console.log('TRIAL ' + JSON.stringify({ d: T.design, b: T.blocks.map(b => [b.id, b.type, b.rail ? 1 : 0, b.off ? 1 : 0, b.split || 0, b.cap || 0, b.anchor ? 1 : 0]) }));
    set({ trial: T });
    await nextFrame();
    if (document.fonts?.ready) await document.fonts.ready;
    if (measureEl) await Promise.all([...measureEl.querySelectorAll('img')].map(im => im.complete ? null : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 4000); })));
    await nextFrame();
    return { st: measure(measureEl, T.design.cols), sizes: measureBlocks(measureEl, T.design.cols) };
  },
  // Finds the best arrangement for the current content:
  // 1. the largest text at which everything fits as it stands;
  // 2. otherwise give side one to the feature, carry the rest of it to side two, and move every other block behind it;
  // 3. otherwise, at the smallest text, hold back the least important blocks until side two fits.
  async autoLayout() {
    // Only one layout pass runs at a time; a second request waits its turn instead of giving up.
    while (layouting) await new Promise(r => setTimeout(r, 60));
    if (!get().doc) return null;
    layouting = true; set({ layoutBusy: true });
    try {
      const src = get().doc;
      const out = await runLayout(src, T => get().measureTrial(T), () => get().doc === src);
      if (!out || get().doc !== src) { get().scheduleLayout(); return null; }   // edited while measuring: go again
      const info = fitReport(src, out);
      const dn = out.doc.design, ds = src.design;
      const same = JSON.stringify(out.doc.blocks) === JSON.stringify(src.blocks) && ['bodyPt', 'density', 'mast', 'photos', 'pulls', 'lead', 'heads', 'even'].every(k => dn[k] === ds[k]) && JSON.stringify(dn.headUp || []) === JSON.stringify(ds.headUp || []);
      if (same) { lastLayout = src; set({ layoutInfo: info, trial: null }); return info; }
      const next = { ...src, blocks: out.doc.blocks, design: dn };
      lastLayout = next;
      set({ doc: next, layoutInfo: info, trial: null, saveState: 'dirty' });   // derived state: not an undo step
      clearTimeout(saveTimer); saveTimer = setTimeout(() => get().flush(), 600);
      return info;
    } finally { layouting = false; set({ trial: null, layoutBusy: false }); }
  },
  // Called whenever the issue changes. Waits for a pause, then lays out again.
  scheduleLayout() {
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => {
      const s = get();
      if (s.doc?.design.auto === false || !s.doc || s.doc === lastLayout) return;
      if (s.busy || layouting) { get().scheduleLayout(); return; }
      get().autoLayout();
    }, 650);
  },
  layoutSummary(info) {
    if (!info) return '';
    const parts = [`Text at ${info.pt} pt.`];
    if (info.split) parts.push(info.featurePages > 2 ? `The article runs over ${info.featurePages} pages.` : 'The article carries over.');
    if (info.squeezes.length) parts.push(`To make room: ${info.squeezes.join(', ')}.`);
    if (info.held.length) parts.push(`Held back: ${info.held.map(h => h.label + (h.blank ? ' (unfilled)' : '')).join(', ')}.`);
    if (!info.ok) parts.push(`Still too long for ${info.pages > 2 ? info.pages + ' pages' : 'one sheet'}: cut about ${info.tooLong} words${info.pages < 8 ? ', or add pages in Design' : ''}.`);
    return parts.join(' ');
  },
  async fitLoop(useAI = true) {
    await get().autoLayout();
    let st = await get().layout();
    for (let round = 0; round < 2 && useAI && get().settings.profile?.aiWrites && get().settings.hasKey && st.some(p => p.over); round++) {
      set({ busy: round ? 'Still long. Cutting a little more…' : 'Too long for the sheet. Cutting to fit…' });
      const pg = pages(get().doc);
      const target = st.map((p, i) => p.over ? `page ${i + 1} must lose about ${Math.ceil((p.overBy || 0.05) * pg[i].reduce((n, b) => n + blockWords(b), 0) * 1.2 + 15)} words` : null).filter(Boolean).join('; ');
      await get().callAI('fit', 'Make every page fit.', { target });
      await get().autoLayout();
      st = await get().layout();
    }
    return st;
  },
  async pourOver() { /* superseded by autoLayout */ },

  /* ---------- paste an article ---------- */
  placeArticle({ headline, deck, byline, text, pulls, pictures, asText, skip }) {
    set({ dialog: null });
    return get().guard('Laying out the article…', async () => {
      const parsed = parseArticle(text, { pulls, pictures, asText, skip });
      const fields = { headline: headline.trim() || parsed.headline || 'Headline', deck: deck.trim(), byline: byline.trim() || parsed.byline, body: parsed.body, format: 'story' };
      get().change(d => {
        const old = d.blocks.find(b => b.type === 'feature');
        const rest = d.blocks.filter(b => b.type !== 'feature' && !(b.type === 'lead' && PLACEHOLDER.test(b.headline)));
        const feat = makeBlock('feature', { kicker: 'Feature', ...(old ? { kicker: PLACEHOLDER.test(old.headline) ? 'Feature' : old.kicker } : {}), ...fields }, old?.id);
        return { ...d, blocks: [feat, ...rest] };
      });
      set({ selectedId: null });
      const info = await get().autoLayout();
      await get().layout();
      const slots = photos(parsed.body).filter(p => !p.url).length;
      const placed = get().doc.blocks.find(b => b.type === 'feature'), pagesNow = get().stats.length, pagesSet = get().doc.design.pages || 2;
      if (placed && (pagesNow > pagesSet || get().stats.some(p => p.over) || parsed.words > targetOf(placed) * 1.25)) set({ dialog: 'trim', deskFor: placed.id });
      get().say(`Article placed: ${parsed.words} words. ${get().layoutSummary(info)}` + (slots ? ` ${slots} caption${slots > 1 ? 's' : ''} waiting for a picture: click the article and add them in the Block panel.` : ''));
    });
  },

  summary(st) {
    const gaps = get().doc.blocks.filter(blockHasGap).length;
    const fit = st.map((p, i) => `page ${i + 1} ${p.over ? 'still runs over' : Math.round((1 - p.free) * 100) + '% full'}`).join(', ');
    return `Layout: ${fit}, text at ${get().doc.design.bodyPt} pt.` + (gaps ? ` ${gaps} block${gaps > 1 ? 's have' : ' has'} gaps to fill, marked in red on the page.` : '');
  },
  async guard(label, fn) {
    if (get().busy) return;
    set({ busy: label }); get().beginGroup();
    try { await fn(); } catch (e) { get().fail(e); } finally { get().endGroup(); set({ busy: null }); }
  },

  /* ---------- AI flows ---------- */
  send(message, opts = {}) {
    if (!opts.toast) set({ panel: 'assistant' });
    return get().guard(opts.label || 'Working on it…', async () => {
      get().post({ role: 'user', text: opts.show || message });
      const res = await get().callAI('edit', message);
      let st = await get().layout();
      if (res.applied && st.some(p => p.over)) st = await get().fitLoop(true);
      get().post({ role: 'assistant', text: res.reply, needs: res.needs, applied: res.applied, note: res.applied ? get().summary(st) : '' });
      if (opts.toast) get().say(res.reply);
    });
  },
  /* ---------- store log ---------- */
  unusedLog() { return get().log.filter(e => !e.usedIn); },
  async addLog(text, image) {
    try { const e = await api.addLog({ text, image }); set({ log: [e, ...get().log] }); return true; }
    catch (err) { get().say(err.message); return false; }
  },
  async removeLog(id) { try { set({ log: await api.removeLog(id) }); } catch (e) { get().say(e.message); } },
  async markLog(ids, usedIn) { if (ids.length) try { set({ log: await api.markLog(ids, usedIn) }); } catch { /* the notes stay unmarked */ } },
  logToOverheard(entry) {
    const line = entry.text.replace(/\n+/g, ' ').trim();
    const cur = get().doc.blocks.find(b => b.type === 'overheard');
    if (cur) get().updateBlock(cur.id, { items: (cur.items ? cur.items.trim() + '\n' : '') + line });
    else { set({ selectedId: null }); get().addBlock('overheard', { heading: 'Overheard at the counter', items: line }); }
    get().markLog([entry.id], 'No. ' + get().doc.meta.issue);
    get().say('Added to Overheard. Use | to add who said it.');
  },
  logToPicture(entry) {
    set({ selectedId: null });
    get().addBlock('art', { image: entry.image, caption: entry.text });
    get().markLog([entry.id], 'No. ' + get().doc.meta.issue);
  },

  /* ---------- the interview ---------- */
  setInterview(patch) {
    set({ interview: { ...get().interview, ...patch } });
    const id = get().doc.id;
    clearTimeout(ivTimer); ivTimer = setTimeout(() => api.saveInterview(id, get().interview).catch(() => {}), 500);
  },
  async ask() {
    if (get().asking) return;
    set({ asking: true });
    try {
      const r = await api.interviewNext({ interview: get().interview, log: logText(get().unusedLog()) });
      get().setInterview({ pending: r.done ? '' : r.question, done: r.done, angle: r.angle || get().interview.angle });
    } catch (e) { get().say(e.message); if (['NO_KEY', 'BAD_KEY', 'BAD_MODEL'].includes(e.code)) set({ dialog: 'settings' }); }
    finally { set({ asking: false }); }
  },
  async answer(text) {
    const iv = get().interview;
    if (!iv.pending) return;
    get().setInterview({ transcript: [...iv.transcript, { q: iv.pending, a: text.trim() }], pending: '' });
    await get().ask();
  },
  async questionList() {
    if (get().asking) return;
    set({ asking: true });
    try { const r = await api.interviewQuestions({ interview: get().interview, log: logText(get().unusedLog()) }); get().setInterview({ questions: r.questions, intro: r.intro }); }
    catch (e) { get().say(e.message); if (['NO_KEY', 'BAD_KEY', 'BAD_MODEL'].includes(e.code)) set({ dialog: 'settings' }); }
    finally { set({ asking: false }); }
  },
  writeFeature(style) {
    set({ dialog: null, panel: 'assistant' });
    return get().guard('Writing the feature from the interview…', async () => {
      const iv = get().interview;
      get().post({ role: 'user', text: `Write the feature from the interview with ${iv.who || 'the speaker'}.` });
      const old = get().doc.blocks.find(b => b.type === 'feature');
      const res = await api.interviewWrite({ doc: get().doc, interview: iv, style, log: logText(get().unusedLog()), hasWidePicture: !!(old?.image && old?.imageWide) });
      let fid = old?.id;
      get().change(d => {
        if (old) return { ...d, blocks: d.blocks.map(b => b.id === old.id ? { ...b, ...res.fields } : b) };
        const nb = makeBlock('feature', res.fields); fid = nb.id;
        return { ...d, blocks: [nb, ...d.blocks] };
      });
      set({ selectedId: null, busy: 'Measuring the real page…' });
      await get().pourOver();
      const st = await get().fitLoop(true);
      const words = blockWords(get().doc.blocks.find(b => b.id === fid) || {});
      const needs = [...res.unverified.map(q => 'Not found word for word in the interview, check or cut: “' + q + '”'), ...res.needs];
      get().post({ role: 'assistant', needs, applied: 1,
        text: res.reply + `\n\n${words} words from ${res.material} words of interview. ` + (res.unverified.length ? `${res.unverified.length} quoted passage${res.unverified.length > 1 ? 's' : ''} could not be matched to the transcript.` : 'Every quotation matched the transcript word for word.'),
        note: get().summary(st) });
    });
  },

  build({ brief, research, pagesWanted, visual, useLog }) {
    set({ panel: 'assistant' });
    return get().guard(research ? 'Researching and writing the issue…' : 'Planning and writing the issue…', async () => {
      const notes = useLog ? get().unusedLog() : [];
      get().post({ role: 'user', text: 'Build the issue' + (notes.length ? ` from ${notes.length} log note${notes.length > 1 ? 's' : ''}` : '') + (brief.trim() ? ' and my notes' : '') + (research ? ', with a wire column' : '') + '.' });
      const res = await get().callAI('build', brief, { research, pagesWanted, log: logText(notes) });
      if (res.applied) get().markLog(notes.map(n => n.id), 'No. ' + get().doc.meta.issue);
      set({ selectedId: null, busy: 'Measuring the real page…' });
      await get().pourOver();
      let st = await get().fitLoop(true);
      let art = null;
      if (visual && get().browser) {
        set({ busy: 'Looking at the printed pages…' });
        await get().flush();
        try { art = await get().callAI('art', '', null, true); } catch (e) { art = { reply: 'Visual check skipped: ' + e.message, applied: 0 }; }
        if (art.applied) st = await get().fitLoop(true);
      }
      get().post({ role: 'assistant', text: res.reply + (art?.reply ? '\n\nArt check: ' + art.reply : ''), needs: res.needs, applied: res.applied + (art?.applied || 0), note: get().summary(st) });
    });
  },
  fitPages() {
    return get().guard('Laying out the pages…', async () => {
      const info = await get().autoLayout();
      await get().layout();
      get().say((info?.ok ? 'Every page fits. ' : '') + get().layoutSummary(info));
    });
  },
  fillGaps() {
    set({ panel: 'assistant' });
    return get().guard('Finding something worth printing…', async () => {
      const st0 = get().stats;
      const target = st0.map((p, i) => !p.over && p.free > 0.12 ? `Page ${i + 1} is about ${Math.round(p.free * 100)}% empty` : null).filter(Boolean).join('. ');
      get().post({ role: 'user', text: 'Fill the empty space.' });
      const res = await get().callAI('fill', 'Fill the empty space well.', { target });
      const st = await get().fitLoop(true);
      get().post({ role: 'assistant', text: res.reply, needs: res.needs, applied: res.applied, note: get().summary(st) });
    });
  },
  artPass() {
    set({ panel: 'assistant' });
    return get().guard('Rendering the pages…', async () => {
      await get().layout(); await get().flush();
      set({ busy: 'Looking at the printed pages…' });
      get().post({ role: 'user', text: 'Art director pass.' });
      const res = await get().callAI('art', '', null, true);
      const st = res.applied ? await get().fitLoop(true) : await get().layout();
      get().post({ role: 'assistant', text: res.reply, needs: res.needs, applied: res.applied, note: res.applied ? get().summary(st) : '' });
    });
  },
  importLink(url) {
    set({ panel: 'assistant' });
    return get().guard('Reading that page…', async () => {
      get().post({ role: 'user', text: 'Import ' + url });
      const res = await get().callAI('import', '', { url });
      const st = await get().layout();
      get().post({ role: 'assistant', text: res.reply, needs: res.needs, applied: res.applied, note: res.applied ? get().summary(st) : '' });
    });
  },
  getNews(label, topic) {
    return get().guard('Searching the web…', async () => {
      const days = get().newsDays;
      const { items, old = 0 } = await api.news(topic, days, get().doc.meta.date);
      set({ news: { label, items, old, days } });
      if (!items.length) get().say(old ? `Only older articles turned up (${old} left out). Try a wider time range or another topic.` : 'Nothing recent came back for that search. Try a wider time range or another topic.');
    });
  },
  /* ---------- proofreading: on this computer, no AI ---------- */
  async proofread() {
    if (get().proofBusy) return;
    set({ proofBusy: true });
    try { await get().flush(); const r = await api.proof(get().doc); set({ proof: { ...r, at: Date.now() } }); if (!r.flags.length) get().say('Proofread: nothing to fix.'); }
    catch (e) { get().say('Proofreading did not run: ' + e.message); }
    finally { set({ proofBusy: false }); }
  },
  // Applies one correction, if the text is still as it was when it was checked.
  fixFlag(f) {
    const b = get().doc.blocks.find(x => x.id === f.id), text = b && b[f.field];
    const drop = () => set({ proof: { ...get().proof, flags: get().proof.flags.filter(x => x !== f) } });
    if (typeof text !== 'string' || text.slice(f.start, f.end) !== f.bad || f.fix == null) { drop(); get().say('That text has changed since it was checked. Proofread again.'); return; }
    const next = text.slice(0, f.start) + f.fix + text.slice(f.end), shift = f.fix.length - f.bad.length;
    useApp.setState({ coalesce: { key: null, at: 0 } });
    get().updateBlock(f.id, { [f.field]: f.field === 'body' || f.field === 'items' ? next : next.replace(/ {2,}/g, ' ') });
    // Later flags in the same field move along with the text.
    set({ proof: { ...get().proof, flags: get().proof.flags.filter(x => x !== f).map(x => x.id === f.id && x.field === f.field && x.start > f.start ? { ...x, start: x.start + shift, end: x.end + shift } : x) } });
  },
  skipFlag(f) { set({ proof: { ...get().proof, flags: get().proof.flags.filter(x => x !== f) } }); },
  acceptWord(word) {
    const w = String(word || '').trim(); if (!w) return;
    const have = String(get().settings.profile.dictionary || '').split(/[,\n]+/).map(s => s.trim()).filter(Boolean);
    if (!have.some(x => x.toLowerCase() === w.toLowerCase())) get().setProfile({ dictionary: [...have, w].join(', ') });
    if (get().proof) set({ proof: { ...get().proof, flags: get().proof.flags.filter(x => x.bad.toLowerCase() !== w.toLowerCase()) } });
  },

  /* ---------- one press fills every block that has a source. No AI. ---------- */
  async pullInto(b) {
    const doc = get().doc;
    if (b.type === 'events') { const r = await api.storeEvents(); get().updateBlock(b.id, { items: r.lines }); return `${r.events.length} event${r.events.length === 1 ? '' : 's'} from the store site`; }
    if (b.type === 'films') {
      // Films already printed in any open list are skipped, and the issue number picks a new handful.
      const skip = String(b.items || '').split('\n').map(l => l.split('|')[0].replace(/\*/g, '').trim()).filter(t => t && !t.startsWith('['));
      const r = await api.pullFilms(doc.meta.issue + '|' + doc.meta.date + '|' + (b.pulls || 0), b.pulled ? skip : []);
      get().updateBlock(b.id, { items: r.lines, url: r.url, urlLabel: r.urlLabel });
      return `${r.films.length} films from the Internet Archive`;
    }
    if (b.type === 'music') { const r = await api.pullMusic(); get().updateBlock(b.id, { items: r.lines }); return `${r.albums.length} albums from MusicBrainz`; }
    return '';
  },
  refreshAll() {
    return get().guard('Refreshing from the store site and catalogs…', async () => {
      const done = [], failed = [];
      for (const b of get().doc.blocks.filter(x => ['events', 'films', 'music'].includes(x.type))) {
        try { const t = await get().pullInto(b); if (t) done.push(t); } catch (e) { failed.push(TYPES[b.type].label + ': ' + e.message); }
      }
      await get().loadWatch(true);
      const w = get().watch;
      if (w && get().doc.blocks.some(b => b.type === 'list' && b.heading === WATCH_HEADING)) { get().watchBlock(); done.push('the authors list'); }
      set({ selectedId: null });
      get().say((done.length ? 'Refreshed: ' + done.join(', ') + '. Check everything before printing.' : 'Nothing to refresh: this issue has no calendar, film, music or author blocks.') + (failed.length ? ' Not refreshed: ' + failed.join(' ') : ''));
    });
  },

  /* ---------- the writers' desk ---------- */
  // A fact ticked off as checked stays ticked with the story.
  toggleFact(id, key) {
    const b = get().doc.blocks.find(x => x.id === id); if (!b) return;
    const have = new Set(b.checked || []);
    have.has(key) ? have.delete(key) : have.add(key);
    get().updateBlock(id, { checked: [...have] });
  },
  // An editor's read by AI: it points at the writer's own sentences and asks questions. It never writes.
  async editorsRead(id) {
    const b = get().doc.blocks.find(x => x.id === id); if (!b) return;
    if (!get().settings.hasKey) { set({ dialog: 'settings' }); get().say('An editor’s read uses AI: add an Anthropic key in Settings first.'); return; }
    set({ dialog: 'read', deskFor: id, read: null, readBusy: true });
    try { const r = await api.read({ block: b, target: targetOf(b) }); if (get().deskFor === id) set({ read: r, readBusy: false }); }
    catch (e) { set({ readBusy: false, dialog: null }); get().fail(e); }
  },
  // Fit to the page: the shorter text goes in, and the story as first written is kept with the block.
  openTrim(id) { set({ dialog: 'trim', deskFor: id }); },
  applyTrim(id, text) {
    const b = get().doc.blocks.find(x => x.id === id), t = b && TYPES[b.type]; if (!t) return;
    const was = String(b[t.text] || ''), before = was.split(/\s+/).filter(Boolean).length, after = String(text).split(/\s+/).filter(Boolean).length;
    get().updateBlock(id, { [t.text]: text, uncut: b.uncut || was });
    get().say(`Cut from ${before} words to ${after}. The full text is kept: Fit to the page, Restore the full text.`);
    get().scheduleLayout?.();
  },
  restoreUncut(id) {
    const b = get().doc.blocks.find(x => x.id === id), t = b && TYPES[b.type]; if (!t || !b.uncut) return;
    get().updateBlock(id, { [t.text]: b.uncut, uncut: undefined });
  },
  // The writer's own decision: take one sentence out of the story.
  cutSentence(id, sentence) {
    const b = get().doc.blocks.find(x => x.id === id); const t = b && TYPES[b.type]; if (!t) return false;
    const esc = sentence.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    const re = new RegExp('[ \\t]*' + esc + '[ \\t]*');
    const text = String(b[t.text] || '');
    if (!re.test(text)) return false;
    const next = text.replace(re, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/ {2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    get().updateBlock(id, { [t.text]: next });
    const r = get().read; if (r) set({ read: { ...r, cuts: r.cuts.filter(c => c.sentence !== sentence), words: next.split(/\s+/).filter(Boolean).length } });
    return true;
  },
  addStorySlot() {
    get().addBlock('article', { kicker: '', headline: '[Working title]', byline: '', body: '', status: 'assigned' });
    set({ panel: 'block' });
  },

  /* ---------- settings apply as you type ---------- */
  setProfile(patch) {
    const { settings, doc } = get();
    const was = settings.profile, now = { ...was, ...patch };
    set({ settings: { ...settings, profile: now } });
    get().change(d => syncProfile(d, was, now), 'profile:' + Object.keys(patch).join());
    profileFrom = profileFrom || was;
    clearTimeout(profileTimer);
    profileTimer = setTimeout(() => get().flushProfile(), 500);
  },
  async flushProfile() {
    clearTimeout(profileTimer);
    if (!profileFrom) return;
    const authorsWas = profileFrom.authors; profileFrom = null;
    const profile = get().settings.profile;
    try {
      await api.saveSettings({ profile, currentId: get().doc.id });
      if (profile.authors !== authorsWas) get().loadWatch(true);
    } catch (e) { get().say('Settings were not saved: ' + e.message); }
  },

  /* ---------- author watch: no AI ---------- */
  async loadWatch(refresh) {
    if (get().watchBusy) return;
    try {
      let w = await api.watch(false);
      set({ watch: w });
      if ((refresh || w.stale) && w.authors.length) {
        set({ watchBusy: true, watchError: '' });
        w = await api.watch(true);
        set({ watch: w });
      }
    } catch (e) { set({ watchError: e.message }); }
    finally { set({ watchBusy: false }); }
  },
  // One list block of the tracked authors' newest books, kept current: pressing again refreshes the same block.
  watchBlock() {
    const w = get().watch; if (!w) return;
    const rows = [];
    for (const a of w.authors) for (const b of a.books.slice(0, 2)) rows.push({ b, a });
    rows.sort((x, y) => y.b.year - x.b.year);
    if (!rows.length) { get().say('No recent books found for your authors yet.'); return; }
    const items = rows.slice(0, 8).map(({ b, a }) => `*${b.title}* | ${a.name} | ${b.upcoming ? 'Coming ' + b.year : b.year}`).join('\n');
    const cur = get().doc.blocks.find(b => b.type === 'list' && b.heading === WATCH_HEADING);
    if (cur) { get().updateBlock(cur.id, { items }); set({ selectedId: cur.id, panel: 'block' }); get().say('Updated “' + WATCH_HEADING + '”.'); }
    else { set({ selectedId: null }); get().addBlock('list', { heading: WATCH_HEADING, items }); set({ panel: 'block' }); get().say('Added “' + WATCH_HEADING + '”. Check the titles before you print.'); }
  },
  watchToList(book, author) {
    const line = `*${book.title}* | ${author} | ${book.upcoming ? 'Coming ' + book.year : book.year}`;
    const cur = get().doc.blocks.find(b => b.type === 'list' && b.heading === WATCH_HEADING) || get().doc.blocks.find(b => b.type === 'list');
    if (cur) {
      if (String(cur.items).includes('*' + book.title + '*')) { get().say('Already in “' + cur.heading + '”.'); return; }
      const kept = String(cur.items || '').split('\n').filter(l => l.trim() && !/^\[/.test(l.trim()));
      get().updateBlock(cur.id, { items: [...kept, line].join('\n') }); get().say('Added to “' + cur.heading + '”.');
    } else { set({ selectedId: null }); get().addBlock('list', { heading: WATCH_HEADING, items: line }); get().say('Added a book list.'); }
  },
  watchToReview(book, author) {
    set({ selectedId: null });
    get().addBlock('review', { title: book.title, author, isbn: book.isbn, image: book.cover, rating: '0', body: '[Your take: what it is, who it’s for, the thing you can’t shake]' });
    set({ panel: 'block' });
  },

  addBrief(item) {
    const line = String(item.headline).replace(/:/g, ' –') + ': ' + item.summary + (item.source ? ' (' + item.source + ')' : '');
    const cur = get().doc.blocks.find(b => b.type === 'briefs' && b.heading === 'From the wire');
    if (cur) get().updateBlock(cur.id, { items: (cur.items ? cur.items.trim() + '\n\n' : '') + line });
    else { set({ selectedId: null }); get().addBlock('briefs', { heading: 'From the wire', items: line }); }
    get().say('Added to “From the wire”.');
  }
}));

if (typeof window !== 'undefined') window.__fb = useApp;   // for the test scripts
