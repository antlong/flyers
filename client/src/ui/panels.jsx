import { useRef, useState } from 'react';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { TYPES, FIELDS, THEMES, LOOKS, PAPERS, BOOKLET, lookOf, paperOf, GROUPS, ABOUT, SHEDS, PAGE_CHOICES, pageName, rowCount, blockWords, blockTitle, blockHasGap, preflight, STORY, STATUS, targetOf, railOf } from '@shared/blocks.js';
import { factCount, sheetWords } from '@shared/desk.js';
import { readerRows, pollCounts } from '@shared/csv.js';
import { puzzleWords, wordSearch } from '@shared/puzzle.js';
import { photos, setPhoto, setCaption, removePhoto, movePhoto, insertPhoto, pickPull } from '@shared/article.js';
import { cleanIsbn, isbn13, validIsbn } from '@shared/isbn.js';
import { SmartInput, RichArea, RowsEditor, hasRows, QrNote } from './editors.jsx';
import { useApp } from '../store.js';
import { api } from '../api.js';

/* ---------- helpers ---------- */
export function pickImage() {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => { const f = input.files[0]; f ? uploadFile(f).then(resolve) : resolve(null); };
    input.click();
  });
}
// Shrinks and stores a picture file (chosen, dropped or pasted). Returns its address, or null.
export function uploadFile(f) {
  return new Promise(resolve => {
    {
      if (!f || !/^image\//.test(f.type)) { useApp.getState().say('That is not a picture file.'); return resolve(null); }
      const rd = new FileReader();
      rd.onload = () => {
        const im = new Image();
        im.onload = async () => {
          // Shrink on the way in: 1400 px is plenty for a column at print resolution.
          const s = Math.min(1, 1400 / Math.max(im.width, im.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
          const x = c.getContext('2d'); const png = f.type === 'image/png' || f.type === 'image/svg+xml';
          if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
          x.drawImage(im, 0, 0, c.width, c.height);
          try { resolve((await api.upload(c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.86))).url); }
          catch (e) { useApp.getState().say(e.message); resolve(null); }
        };
        im.onerror = () => { useApp.getState().say('That file could not be read as a picture.'); resolve(null); };
        im.src = rd.result;
      };
      rd.readAsDataURL(f);
    }
  });
}

function Menu({ label, right, children }) {
  const ref = useRef(null);
  return (
    <details className={'menu' + (right ? ' right' : '')} ref={ref} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) ref.current.open = false; }}>
      <summary>{label}</summary>
      <div className="pop" onClick={() => { ref.current.open = false; }}>{children}</div>
    </details>
  );
}
export { Menu };

/* ---------- outline ---------- */
function Row({ b }) {
  const selectedId = useApp(s => s.selectedId);
  const { select, removeBlock, duplicateBlock } = useApp.getState();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: b.id });
  const style = { transform: CSS.Translate.toString(transform), transition };
  const pagesSet = useApp(s => s.doc.design.pages || 2);
  const grip = <button className="grip" {...attributes} {...listeners} aria-label="Drag to reorder" title="Drag to reorder">⋮⋮</button>;
  if (b.type === 'break') {
    return (
      <div ref={setNodeRef} style={style} className={'orow brk' + (isDragging ? ' drag' : '')}>
        {grip}<div className="txt">{pageName(useApp.getState().doc.blocks.filter(x => x.type === 'break').indexOf(b) + 1, pagesSet, true)} starts here</div>
        <button className="x" onClick={() => removeBlock(b.id)} aria-label="Remove page break" title="Remove page break">✕</button>
      </div>
    );
  }
  const t = TYPES[b.type], n = blockWords(b);
  return (
    <div ref={setNodeRef} style={style} className={'orow' + (selectedId === b.id ? ' sel' : '') + (isDragging ? ' drag' : '') + (b.off ? ' held' : '')} onClick={() => select(b.id)}>
      {grip}
      <div className="txt">
        <div className="ty">{t.label}{b.anchor && !b.off && <i title="Pinned to the foot of its side">⚓ foot</i>}{b.rank === 'keep' && <i title="Always printed">★</i>}{b.off && <em title="Not printed: there is no room for it in this issue. It returns when there is space.">● {blockHasGap(b) ? 'held back until filled in' : 'held back, no room'}</em>}{!b.off && blockHasGap(b) && <em title="Has a gap to fill">● gap</em>}</div>
        <div className="ti">{blockTitle(b) || '\u00a0'}</div>
      </div>
      {t.budget && <span className={'wc' + (n > t.budget * 1.1 ? ' over' : '')} title="Words used / word budget">{n}/{t.budget}</span>}
      <button className="x" onClick={e => { e.stopPropagation(); duplicateBlock(b.id); }} aria-label="Duplicate" title="Duplicate">⧉</button>
      <button className="x" onClick={e => { e.stopPropagation(); removeBlock(b.id); }} aria-label="Remove" title="Remove">✕</button>
    </div>
  );
}

// What the layout engine did, and what would fit more. Always visible above the outline.
function FitReport() {
  const info = useApp(s => s.layoutInfo), working = useApp(s => s.layoutBusy), auto = useApp(s => s.doc.design.auto !== false);
  const { updateBlock, select } = useApp.getState();
  if (!auto) return <div className="fit"><b>Automatic layout is off.</b><span className="note">Turn it on in the Design tab to have the page fit itself.</span></div>;
  if (!info) return <div className="fit"><b>{working ? 'Working out the best fit…' : 'Measuring the page…'}</b></div>;
  const room = info.held.filter(h => !h.blank), blank = info.held.filter(h => h.blank);
  const np = info.pages || 2;
  const head = !info.ok ? (np > 2 ? `Too much for ${np} pages` : np === 1 ? 'Too much for one side' : 'Too much for one sheet') : room.length ? `${room.length} block${room.length > 1 ? 's' : ''} held back for room` : 'Everything fits';
  return (
    <div className={'fit' + (!info.ok || room.length ? ' warn' : '')}>
      <b>{head}{working ? ' (updating…)' : ''}</b>
      <span className="note">Text {info.pt} pt ({info.legible}). {info.fill.map((f, i) => pageName(i, np, i === 0) + ' ' + f + '%' + (i === 0 ? ' full' : '')).join(', ')}.{info.split ? (info.featurePages > 2 ? ` The article runs over ${info.featurePages} pages.` : ' The article carries over.') : ''}{info.reordered ? ' Blocks were reordered to pack the columns.' : ''}</span>
      {info.squeezes.length > 0 && <span className="note">Done to make room: {info.squeezes.join(', ')}.</span>}
      {info.ok && info.filled.length > 0 && <span className="note">There was room to spare, so to fill the sheet: {info.filled.join(', ')}. The Stories tab shows how many more words it would hold.</span>}
      {room.map(h => (
        <div className="fitrow" key={h.id}>
          <button className="link" onClick={() => select(h.id)}>{h.label}{h.title ? ' “' + h.title.slice(0, 22) + '”' : ''}</button>
          <span>{h.words} words</span>
          <button className="sm" title="Always print this block. Something less important is held back instead." onClick={() => updateBlock(h.id, { rank: 'keep' })}>Must print</button>
        </div>
      ))}
      {blank.length > 0 && <span className="note">{blank.length} unfilled placeholder{blank.length > 1 ? 's are' : ' is'} hidden until filled in.</span>}
      {info.tips.length > 0 && <ul>{info.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>}
    </div>
  );
}

function Checks() {
  const doc = useApp(s => s.doc), fold = useApp(s => s.foldQr);
  const list = [...preflight(doc), ...fold.map(f => ({ id: f.id, text: `A QR code lies across the middle of ${pageName(f.page, doc.design.pages || 2)}, where the sheet folds. A folded copy may not scan: move the block up or down, or pin it to the foot.` }))];
  if (!list.length) return null;
  return (
    <div className="fit warn">
      <b>Before you print: {list.length} thing{list.length > 1 ? 's' : ''} to check</b>
      <ul>{list.map((c, i) => <li key={i}><button className="link" style={{ textAlign: 'left' }} onClick={() => useApp.getState().select(c.id)}>{c.text}</button></li>)}</ul>
    </div>
  );
}
function Proof() {
  const proof = useApp(s => s.proof), blocks = useApp(s => s.doc.blocks);
  const { fixFlag, skipFlag, acceptWord, select } = useApp.getState();
  if (!proof || !proof.flags.length) return null;
  const one = f => f.bad.trim().split(/\s+/).length === 1 && /^[\p{L}'’-]+$/u.test(f.bad.trim());
  return (
    <div className="fit proof">
      <b>Proofread: {proof.flags.length}{proof.more ? '+' : ''} to look at</b>
      <ul>{proof.flags.map((f, i) => { const b = blocks.find(x => x.id === f.id); return (
        <li key={f.id + f.field + f.start + i}>
          <button className="link" style={{ textAlign: 'left' }} onClick={() => select(f.id)}><span className="bad">{f.bad}</span>{f.fix != null && <> → <span className="good">{f.fix === '' ? '(remove)' : f.fix}</span></>}</button>
          <small>{b ? TYPES[b.type].label : ''}{f.message ? ' · ' + f.message : ''}</small>
          <span className="row" style={{ marginTop: 3 }}>
            {f.fix != null && <button className="sm" onClick={() => fixFlag(f)}>Fix</button>}
            <button className="sm ghost" onClick={() => skipFlag(f)}>Leave it</button>
            {one(f) && <button className="sm ghost" title="Never flag this word again" onClick={() => acceptWord(f.bad.trim())}>Always accept</button>}
          </span>
        </li>
      ); })}</ul>
    </div>
  );
}
export function Outline() {
  const blocks = useApp(s => s.doc.blocks), proofBusy = useApp(s => s.proofBusy);
  const { moveBlock, addBlock, importLink } = useApp.getState();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  return (
    <div className="pane">
      <div className="row" style={{ marginBottom: 12 }}>
        <Menu label="+ Add block">
          <div className="addgrid">{GROUPS.map(g => <div className="addgroup" key={g.name}><h4>{g.name}</h4>
            {g.types.map(k => <button key={k} onClick={() => addBlock(k)}><b>{TYPES[k].label}</b><small>{ABOUT[k]}</small></button>)}</div>)}</div>
          <button onClick={() => useApp.setState({ dialog: 'link' })}>From a link (uses AI)…</button>
        </Menu>
        <button title="Checks spelling and grammar on this computer. Nothing is sent anywhere, and no AI is used." disabled={proofBusy} onClick={() => useApp.getState().proofread()}>{proofBusy ? 'Reading…' : 'Proofread'}</button>
        <button title="Fills the calendar from the store site, films from the Internet Archive, music from MusicBrainz and the authors list. No AI." onClick={() => useApp.getState().refreshAll()}>Refresh from sources</button>
      </div>
      <FitReport />
      <Checks />
      <Proof />
      <p className="pagehead">{pageName(0, useApp.getState().doc.design.pages || 2, true)}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) moveBlock(active.id, over.id); }}>
        <SortableContext items={blocks.map(b => b.id)} strategy={verticalListSortingStrategy}>
          {blocks.map(b => <Row key={b.id} b={b} />)}
        </SortableContext>
      </DndContext>
      <p className="note" style={{ marginTop: 10 }}>Blocks fill the first column top to bottom, then the next. Drag to reorder, or click a block on the page to edit it.</p>
    </div>
  );
}

/* ---------- the writers' desk ---------- */
// On a story: where it stands, how long it should be, what the writer was asked for, and the two reading tools.
function StoryDesk({ b }) {
  const { updateBlock, editorsRead } = useApp.getState();
  const fc = factCount(b), n = blockWords(b);
  return (
    <div className="card desk">
      <div className="two">
        <label>Status<select value={b.status || ''} onChange={e => updateBlock(b.id, { status: e.target.value || undefined })}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Length to write to<input type="number" min="20" max="5000" step="10" value={b.target || ''} placeholder={String(TYPES[b.type].budget)} onChange={e => updateBlock(b.id, { target: e.target.value ? Number(e.target.value) : undefined })} /></label>
      </div>
      <label style={{ marginBottom: 6 }}>Brief for the writer<textarea rows={2} value={b.brief || ''} placeholder="What the piece is about and who to talk to. Goes on the assignment sheet, never on the page." onChange={e => updateBlock(b.id, { brief: e.target.value || undefined })} /></label>
      {(b.type === 'lead' || b.type === 'article') && <label style={{ marginBottom: 6 }}>Shape on the page<select value={b.shape || ''} onChange={e => updateBlock(b.id, { shape: e.target.value || undefined })}>
        <option value="">Automatic</option><option value="wide">Across the page: headline on top, text in columns under it</option><option value="column">In one column</option></select></label>}
      {(() => { const t = targetOf(b), over = n - t; return <div className={'fitline' + (over > t * 0.05 ? ' over' : '')}>
        <span><b>{n}</b> words. {over > t * 0.05 ? `About ${over} too long for its place (${t}).` : `Fits its place (${t}).`}{b.uncut ? ' Cut from the full text.' : ''}</span>
        <button className={over > t * 0.05 ? 'primary' : 'sm'} disabled={n < 60 && !b.uncut} onClick={() => useApp.getState().openTrim(b.id)}>Fit to the page</button></div>; })()}
      <div className="row">
        <button className="sm" disabled={!fc.total} title="Names, numbers, dates, titles and quotes found in this story, to tick off as someone checks them. Found by the site itself, without AI." onClick={() => useApp.setState({ dialog: 'facts', deskFor: b.id })}>Facts to check{fc.total ? ` (${fc.checked} of ${fc.total})` : ''}</button>
        <button className="sm" disabled={n < 40} title="AI reads the draft as an editor would: sentences that could go, places a reader would stumble, questions still open. It points and asks. It never writes or changes a word." onClick={() => editorsRead(b.id)}>Editor’s read (AI)</button>
      </div>
    </div>
  );
}
// Every story in the issue, against what the sheet holds.
export function Stories() {
  const doc = useApp(s => s.doc), info = useApp(s => s.layoutInfo);
  const { select, updateBlock, addStorySlot } = useApp.getState();
  const list = doc.blocks.filter(b => STORY.has(b.type));
  const sw = sheetWords(doc, info), np = doc.design.pages || 2;
  const full = sw.holds ? Math.min(100, Math.round(sw.written / sw.holds * 100)) : 0;
  return (
    <div className="pane">
      <div className="fit">
        <b>{sw.written.toLocaleString()} words written{sw.holds ? ` of about ${sw.holds.toLocaleString()} this ${np > 2 ? np + '-page issue' : 'sheet'} holds` : ''}</b>
        {sw.holds > 0 && <div className={'wbar' + (info && !info.ok ? ' over' : '')} style={{ margin: '6px 0' }}><b style={{ width: full + '%' }} /></div>}
        <span className="note">{!sw.holds ? 'Measured once the page has been laid out.' : info && !info.ok ? 'More than fits. The Outline tab says how much to cut.' : sw.room >= 60 ? `Room for about ${sw.room.toLocaleString()} more words at ordinary text size: one more story of that length, or a few short ones. Until then the type is set larger to fill the sheet.` : 'The sheet is full.'}</span>
      </div>
      <div className="row" style={{ margin: '10px 0' }}>
        <button onClick={addStorySlot} title="Adds an empty article with a working title, to assign to a writer.">+ Story slot</button>
        <button onClick={() => useApp.setState({ dialog: 'sheet' })} title="The stories, writers, lengths and briefs as plain text to send to your writers.">Assignment sheet…</button>
      </div>
      {!list.length && <p className="empty">No stories yet. Add a story slot, or paste an article.</p>}
      {list.map(b => { const n = blockWords(b), want = targetOf(b), fc = factCount(b), who = String(b.byline || b.reviewer || '').replace(/^by\s+/i, ''); return (
        <div className={'story-row' + (b.off ? ' held' : '')} key={b.id}>
          <button className="link" style={{ textAlign: 'left' }} onClick={() => select(b.id)}><b>{blockTitle(b) || 'No title yet'}</b></button>
          <small>{TYPES[b.type].label}{who ? ' · ' + who : ' · no writer yet'}{b.off ? ' · held back' : ''}</small>
          <div className={'wbar' + (n > want * 1.1 ? ' over' : '')}><b style={{ width: Math.min(100, n / want * 100) + '%' }} /></div>
          <div className="story-meta">
            <span>{n} of {want} words{n > want * 1.1 ? `, ${n - want} over` : ''}</span>
            {fc.total > 0 && <button className="link" onClick={() => useApp.setState({ dialog: 'facts', deskFor: b.id })}>{fc.checked} of {fc.total} facts checked</button>}
            <select aria-label="Status" value={b.status || ''} onChange={e => updateBlock(b.id, { status: e.target.value || undefined })}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
        </div>
      ); })}
      <p className="note" style={{ marginTop: 10 }}>Lengths are what each piece is written to. Change one on the Block tab. Nothing here prints.</p>
    </div>
  );
}

/* ---------- inspector ---------- */
const QUICK = {
  draft: ['Notes to copy', b => `Turn the rough notes in this block's text into finished copy of about ${TYPES[b.type].budget} words. Use only the facts and opinions in the notes. Change only this block.`],
  tighten: ['Tighten to budget', b => `Tighten this block to at most ${TYPES[b.type].budget} words. Keep every fact, name, date and title. Change only this block.`],
  headline: ['Better headline', () => 'Write a stronger headline for this block. Change only its headline.'],
  proof: ['Proofread', () => 'Proofread this block. Fix spelling, punctuation and grammar only. Change nothing else.'],
  classified: ['Fake classified', () => 'Replace this filler with a new fake classified ad of 25 to 40 words, plainly fictional, and set its attribution to Classifieds.']
};
const QUICK_FOR = { feature: ['tighten', 'headline', 'proof'], overheard: ['proof'], lead: ['draft', 'tighten', 'headline', 'proof'], article: ['draft', 'tighten', 'headline', 'proof'], review: ['draft', 'tighten', 'proof'],
  briefs: ['tighten', 'proof'], list: ['proof'], events: ['proof'], callout: ['tighten', 'proof'], filler: ['classified', 'proof'] };

const bookFacts = d => { const f = [d.binding, d.price, d.published && 'published ' + d.published].filter(Boolean).join(', '); return (f ? ' ' + f + '.' : '') + (d.availability ? ' ' + d.availability + '.' : ''); };
// Adds a line to a book list from an ISBN: title, author, and format and price from the store catalog.
function AddByIsbn({ b }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const go = async () => {
    const n = cleanIsbn(code); if (!n || busy) return;
    setBusy(true); setMsg(null);
    try {
      const d = await api.isbn(n);
      const line = `*${d.title}* | ${d.author} | ${[d.binding, d.price].filter(Boolean).join(', ')}`;
      const kept = String(b.items || '').split('\n').filter(l => l.trim() && !/^\[/.test(l.trim()));
      useApp.getState().updateBlock(b.id, { items: [...kept, line].join('\n') });
      setCode(''); setMsg({ ok: true, text: `Added ${d.title} from ${d.source}.` + bookFacts(d) });
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  return (<>
    <label>Add a book by ISBN<span className="row tight">
      <input type="text" inputMode="numeric" value={code} placeholder="Scan or type an ISBN" onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      <button className="sm" disabled={busy || !cleanIsbn(code)} onClick={e => { e.preventDefault(); go(); }}>{busy ? 'Looking…' : 'Add'}</button>
    </span></label>
    {msg && <p className={'keymsg' + (msg.ok ? '' : ' bad')} role="status">{msg.text}</p>}
  </>);
}
// ISBN lookup. The result, or the exact reason it failed, stays on screen under the field.
function IsbnField({ b, label }) {
  const { updateBlock } = useApp.getState();
  const [looking, setLooking] = useState(false);
  const [msg, setMsg] = useState(null);
  const n = cleanIsbn(b.isbn);
  const go = async () => {
    if (looking || !n) return;
    setLooking(true); setMsg(null);
    try {
      const d = await api.isbn(n);
      updateBlock(b.id, { title: d.title || b.title, author: d.author || b.author, image: d.image || b.image });
      setMsg({ ok: true, text: `Found in ${d.source}: ${d.title}${d.author ? ' by ' + d.author : ''}.` + bookFacts(d) + (d.image ? '' : ' No cover there: upload one below.') + ' Check it against the book.' });
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setLooking(false); }
  };
  return (<>
    <label>{label}<small>Looks in your store catalog first, then the public book databases. No AI key needed.</small><span className="row tight">
      <input type="text" inputMode="numeric" value={b.isbn} onChange={e => { updateBlock(b.id, { isbn: e.target.value }); setMsg(null); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      <button className="sm" disabled={looking || !n} onClick={e => { e.preventDefault(); go(); }}>{looking ? 'Looking…' : 'Look up'}</button>
    </span></label>
    {msg && <p className={'keymsg' + (msg.ok ? '' : ' bad')} role="status">{msg.text}</p>}
  </>);
}
// Fills the calendar from the store's own events page. No AI.
// Films from the Internet Archive, albums from MusicBrainz. No AI.
function PullCulture({ b }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const films = b.type === 'films';
  const [n, setN] = useState(0);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const t = await useApp.getState().pullInto({ ...b, pulled: n > 0, pulls: n });
      setN(n + 1);
      setMsg({ ok: true, text: `Pulled ${t}. ${films ? 'These are films from 1968 or earlier in the Archive’s feature-film collection; watch the link before you print it, and add a line on why each is worth it. Press again for a different handful.' : 'MusicBrainz is edited by volunteers: check names and dates, cut what does not fit the shop, and add a few words on each.'}` });
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  return (<>
    <div className="quick"><button className="sm primary" disabled={busy} onClick={go}>{busy ? 'Looking…' : films ? (n ? 'Pull a different handful' : 'Pull free films from the Internet Archive') : 'Pull new releases from MusicBrainz'}</button></div>
    {msg && <p className={'keymsg' + (msg.ok ? '' : ' bad')} role="status">{msg.text}</p>}
    {!films && <p className="note" style={{ marginTop: 4 }}>Styles followed are set in Settings. Films on Tubi, Pluto or Kanopy have no public list to read from, so add those rows by hand.</p>}
  </>);
}
// Responses from an online form, exported as a spreadsheet (CSV), read on this computer.
function ImportCsv({ b }) {
  const [msg, setMsg] = useState(null);
  const poll = b.type === 'poll';
  const pick = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.csv,text/csv';
    input.onchange = async () => {
      const f = input.files[0]; if (!f) return;
      const text = await f.text();
      if (poll) {
        const opts = String(b.items || '').split('\n').map(l => l.split('|')[0].trim()).filter(t => t && !t.startsWith('['));
        const r = pollCounts(text, opts);
        if (!r.lines.length) return setMsg({ ok: false, text: 'No column in that file looks like poll answers.' });
        useApp.getState().updateBlock(b.id, { items: r.lines.join('\n') });
        setMsg({ ok: true, text: `Counted ${r.total} answers from the column “${r.col}”. The block now prints the results as bars.` });
      } else {
        const r = readerRows(text);
        if (!r.lines.length) return setMsg({ ok: false, text: 'No responses were found in that file.' });
        const kept = String(b.items || '').split('\n').filter(l => l.trim() && !l.trim().startsWith('['));
        const fresh = r.lines.filter(l => !kept.includes(l));
        useApp.getState().updateBlock(b.id, { items: [...kept, ...fresh].join('\n') });
        setMsg({ ok: true, text: `Added ${fresh.length} submission${fresh.length === 1 ? '' : 's'} from the column “${r.textCol}”${r.nameCol ? ', signed from “' + r.nameCol + '”' : ', unsigned'}${r.refused ? `. ${r.refused} left out because the sender said not to print` : ''}. They are word for word: remove the ones you will not run, and trim only with the writer’s leave.` });
      }
    };
    input.click();
  };
  return (<>
    <div className="quick"><button className="sm" onClick={pick}>{poll ? 'Count votes from a responses file (CSV)' : 'Import submissions from a responses file (CSV)'}</button></div>
    {msg && <p className={'keymsg' + (msg.ok ? '' : ' bad')} role="status">{msg.text}</p>}
    <p className="note" style={{ marginTop: 4 }}>{poll ? 'Make the poll in any form tool, put its link in the QR field, then export the responses as CSV and load them here for the next issue.' : 'Works with the CSV export from Google Forms and similar. Email addresses are never imported. Paper slips from the counter can be typed in as rows.'}</p>
  </>);
}
function PuzzleNote({ b }) {
  const words = puzzleWords(b.items), p = wordSearch(b.items, b.id);
  const { doc, updateBlock } = useApp.getState();
  const fromIssue = () => {
    // Surnames and single-word titles already printed in this issue make a puzzle that belongs to it.
    const pool = new Set();
    for (const x of doc.blocks) {
      if (x.type === 'review') { pool.add(String(x.author).split(' ').pop()); for (const w of String(x.title).split(/\s+/)) pool.add(w); }
      if (x.type === 'list' || x.type === 'films' || x.type === 'music') for (const l of String(x.items || '').split('\n')) { const c = l.split('|').map(s => s.replace(/\*/g, '').trim()); if (c[1] && x.type === 'list') pool.add(c[1].split(' ').pop()); for (const w of (c[0] || '').split(/\s+/)) pool.add(w); }
    }
    const got = puzzleWords([...pool].filter(w => !/^\[/.test(w) && w.replace(/[^A-Za-z]/g, '').length >= 5).join(',')).slice(0, 14);
    if (got.length < 6) { useApp.getState().say('Not enough names and titles in this issue yet. Fill in the reviews and lists first, or type your own words.'); return; }
    updateBlock(b.id, { items: got.join(', ') });
  };
  return (<>
    <div className="quick"><button className="sm" onClick={fromIssue}>Use names and titles from this issue</button></div>
    <p className="note" style={{ marginTop: 4 }}>{words.length} word{words.length === 1 ? '' : 's'} in a {p.size || 0} × {p.size || 0} grid, made without AI.{p.skipped?.length ? ' Did not fit: ' + p.skipped.join(', ') + '.' : ''} The grid stays the same until the words change, so the answer key next issue matches. “Next issue” turns this block into the answers for you.</p>
  </>);
}
function PullEvents({ b }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.storeEvents();
      useApp.getState().updateBlock(b.id, { items: r.lines });
      setMsg({ ok: true, text: `${r.events.length} event${r.events.length > 1 ? 's' : ''} pulled from ${r.url.replace(/^https?:\/\/(www\.)?/, '')}. Check the dates, then add prices or details after the time.` });
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  return (<>
    <div className="quick"><button className="sm primary" disabled={busy} onClick={go}>{busy ? 'Reading the store site…' : 'Pull events from the store site'}</button></div>
    {msg && <p className={'keymsg' + (msg.ok ? '' : ' bad')} role="status">{msg.text}</p>}
  </>);
}

function Field({ b, name }) {
  const f = FIELDS[name], t = TYPES[b.type];
  const { updateBlock, say } = useApp.getState();
  const [looking, setLooking] = useState(false);
  const set = v => updateBlock(b.id, { [name]: v });
  const label = name === 'image' && b.type === 'review' ? 'Cover' : name === 'heading' && b.type !== 'callout' ? 'Section heading' : name === 'wide' && b.type === 'lead' ? 'Headline spans the full page width' : f.label;
  const hint = t.hints?.[name] || (name === 'body' && b.type === 'review' ? 'Your opinion goes here. The AI never reviews a book for you; it only shapes your notes.' : name === 'body' && (b.type === 'lead' || b.type === 'article') ? 'Blank line between paragraphs. Rough notes are fine: press Notes to copy.' : '');
  const rows = b.type === 'feature' && name === 'body' ? 22 : f.rows;
  switch (f.kind) {
    case 'text': {
      if (name === 'url' && b.type === 'review') {
        const n = cleanIsbn(b.isbn), site = String(useApp.getState().settings.profile.url || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        return <label>Link for a “scan to get it” QR code (empty for none)<span className="row tight">
          <SmartInput plain value={b.url} onChange={set} />
          <button className="sm" disabled={!validIsbn(n) || !site} title={validIsbn(n) ? '' : 'Enter the ISBN first'} onClick={e => { e.preventDefault(); set(`https://${site}/browse/filter/t/${isbn13(n)}`); }}>Use its page on the store site</button>
        </span><QrNote url={b.url} max={1} /></label>;
      }
      if (name === 'url') return <label>{label}<SmartInput plain value={b.url} onChange={set} /><QrNote url={b.url} max={b.wide ? 1.3 : 1.2} /></label>;
      return <label>{label}<SmartInput value={b[name]} onChange={set} /></label>;
    }
    case 'area': {
      if (name === 'items' && hasRows(b.type)) return <div className="fieldset"><div className="flabel">{{ facts: 'Facts', numbers: 'Figures', timeline: 'Moments', list: 'Books', events: 'Events', films: 'Films', music: 'Releases', voices: 'Submissions', poll: 'Answers', ads: 'Notices' }[b.type] || 'Lines'}{hint && <small>{hint}</small>}</div><RowsEditor type={b.type} value={b[name]} onChange={set} /></div>;
      const tools = b.type === 'feature' && name === 'body' ? ['b', 'i', 'sub', 'pull', 'tidy'] : ['b', 'i', 'tidy'];
      const feat = b.type === 'feature' && name === 'body';
      return <div className="fieldset"><div className="flabel">{label}{hint && <small>{hint}</small>}</div><RichArea value={b[name]} onChange={set} rows={rows} tools={tools}
        onPicture={feat ? async (file, pos) => { const u = file ? await uploadFile(file) : await pickImage(); if (u) set(insertPhoto(useApp.getState().doc.blocks.find(x => x.id === b.id).body, u, '', pos).body); } : undefined} /></div>;
    }
    case 'select': return <label>{label}<select value={b[name]} onChange={e => set(e.target.value)}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
    case 'check': return <label className="chk"><input type="checkbox" checked={!!b[name]} onChange={e => set(e.target.checked)} />{label}</label>;
    case 'rating': return (
      <label>{label}<select value={String(Number(b[name]) || 0)} onChange={e => set(e.target.value)}>
        {[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(n => <option key={n} value={String(n)}>{n ? (Math.floor(n) || '') + (n % 1 ? '½' : '') + ' of 5 daggers' : 'No rating'}</option>)}
      </select></label>
    );
    case 'isbn': return <IsbnField b={b} label={label} />;
    case 'image': return (
      <label onDragOver={e => e.preventDefault()} onDrop={async e => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) { const u = await uploadFile(f); if (u) set(u); } }}>{label}
        {b[name] && <img className="thumb" src={b[name]} alt="" />}<span className="row tight">
        <input type="text" placeholder="Paste an image address" value={String(b[name] || '').startsWith('/assets-user/') ? '' : b[name] || ''} onChange={e => set(e.target.value)} />
        <button className="sm" onClick={async e => { e.preventDefault(); const url = await pickImage(); if (url) set(url); }}>{b[name] ? 'Replace' : 'Upload'}</button>
        {b[name] && <button className="sm ghost" onClick={e => { e.preventDefault(); set(''); }}>Remove</button>}
      </span><small>{b[name] ? 'Remove takes it off the page.' : 'Upload, paste an address, or drop a picture file here.'}</small>
      {name === 'image' && b.type !== 'review' && <button className="sm" style={{ marginTop: 5 }} onClick={e => { e.preventDefault(); useApp.setState({ dialog: 'art', artFor: { id: b.id, field: name } }); }}>Find public-domain art…</button>}</label>
    );
    default: return null;
  }
}

function AutoPullNote({ b }) {
  const on = useApp(s => s.doc.design.autoPull !== false), pulls = useApp(s => s.doc.design.pulls);
  const pick = on ? pickPull(b.body) : null;
  if (!pick) return null;
  return <p className="note" style={{ marginTop: 0 }}>{pulls === 'none' ? 'Pull quotes are dropped to save room.' : <>Pull quote chosen for you: <i>“{pick.text}”</i> It is someone’s own words from the article. To choose another, put the cursor in a paragraph and press <b>Pull quote</b>; to have none, untick it under Design, Look.</>}</p>;
}
// Every picture inside the feature text: see it, caption it, move it, swap it, take it out.
function ArticlePics({ b }) {
  const { updateBlock } = useApp.getState();
  const list = photos(b.body);
  const type = fn => updateBlock(b.id, { body: fn(useApp.getState().doc.blocks.find(x => x.id === b.id).body) });
  // Button presses are each their own Undo step; typing a caption is one step.
  const body = fn => { useApp.setState({ coalesce: { key: null, at: 0 } }); type(fn); useApp.setState({ coalesce: { key: null, at: 0 } }); };
  const total = b.body.split(/\n\s*\n/).filter(p => p.trim()).length;
  return (
    <div className="fieldset">
      <div className="flabel">Pictures in the article<small>{list.length ? 'Each sits between two paragraphs. Remove takes the picture and its caption out; Undo brings it back.' : 'None yet.'}</small></div>
      {list.map((ph, k) => (
        <div className="picrow" key={ph.index + ':' + ph.url}>
          {ph.url ? <img src={ph.url} alt="" /> : <div className="nopic">No picture yet</div>}
          <div className="picbody">
            <SmartInput value={ph.caption} placeholder="Caption (optional)" aria-label={'Caption for picture ' + (k + 1)} onChange={v => type(t => setCaption(t, ph.index, v))} />
            <div className="row" style={{ marginTop: 4 }}>
              <button type="button" className="sm" onClick={async () => { const u = await pickImage(); if (u) body(t => setPhoto(t, ph.index, u)); }}>{ph.url ? 'Replace' : 'Add picture'}</button>
              <button type="button" className="sm" title="Move one paragraph earlier" disabled={ph.index === 0} onClick={() => body(t => movePhoto(t, ph.index, -1))}>↑</button>
              <button type="button" className="sm" title="Move one paragraph later" disabled={ph.index >= total - 1} onClick={() => body(t => movePhoto(t, ph.index, 1))}>↓</button>
              <button type="button" className="sm ghost" aria-label={'Remove picture ' + (k + 1)} onClick={() => body(t => removePhoto(t, ph.index))}>Remove</button>
            </div>
          </div>
        </div>
      ))}
      <div className="row"><button type="button" className="sm" onClick={async () => { const u = await pickImage(); if (u) body(t => insertPhoto(t, u).body); }}>+ Add a picture</button>
      <button type="button" className="sm" onClick={() => useApp.setState({ dialog: 'art', artFor: { id: b.id, field: 'body' } })}>Find public-domain art…</button></div>
    </div>
  );
}

export function Inspector() {
  const b = useApp(s => s.doc.blocks.find(x => x.id === s.selectedId));
  const busy = useApp(s => s.busy), aiWrites = useApp(s => !!s.settings.profile.aiWrites);
  const { send } = useApp.getState();
  if (!b || b.type === 'break') return <div className="pane"><p className="empty">Click a block on the page or in the outline to edit it here.</p></div>;
  const t = TYPES[b.type], n = blockWords(b), want = targetOf(b) || t.budget;
  return (
    <div className="pane">
      <h2>{t.label}</h2>
      {t.budget && <>
        <div className="note">{n} of about {want} words</div>
        <div className={'wbar' + (n > want * 1.1 ? ' over' : '')}><b style={{ width: Math.min(100, (n / want) * 100) + '%' }} /></div>
      </>}
      {STORY.has(b.type) && <StoryDesk b={b} />}
      {aiWrites && QUICK_FOR[b.type] && <div className="quick">
        {QUICK_FOR[b.type].map(k => <button key={k} className="sm" disabled={!!busy} onClick={() => send(QUICK[k][1](b), { show: QUICK[k][0] + ': ' + t.label, toast: true })}>{QUICK[k][0]}</button>)}
      </div>}
      {b.off && <p className="warn">{blockHasGap(b) ? 'Held back: this block still has [placeholders], so the article was given its space. Fill it in and it comes back.' : 'Held back: there is no room for this block in this issue, so it will not print. Shorten or remove something and it returns.'}</p>}
      {b.type === 'feature' && <div className="quick"><button className="sm primary" disabled={!!busy} onClick={() => useApp.setState({ dialog: 'paste' })}>Paste a new article</button><button className="sm" disabled={!!busy} onClick={() => useApp.setState({ dialog: 'interview' })}>Interview</button></div>}
      {b.type !== 'feature' && <div className="card place">
        <label style={{ marginBottom: 6 }}>If the sheet is full<select value={b.rank || ''} onChange={e => useApp.getState().updateBlock(b.id, { rank: e.target.value || undefined })}>
          <option value="keep">Must print: hold something else back instead</option><option value="">Normal</option><option value="low">Hold this back first</option></select></label>
        <label className="chk" style={{ marginBottom: 0 }}><input type="checkbox" checked={!!b.anchor} onChange={e => useApp.getState().updateBlock(b.id, { anchor: e.target.checked || undefined })} />Pin to the foot of its side</label>
      </div>}
      {b.type === 'events' && <PullEvents b={b} />}
      {(b.type === 'films' || b.type === 'music') && <PullCulture b={b} />}
      {(b.type === 'voices' || b.type === 'poll') && <ImportCsv b={b} />}
      {b.type === 'puzzle' && <PuzzleNote b={b} />}
      {SHEDS.has(b.type) && b.cap > 0 && b.cap < rowCount(b) && <p className="warn">To make room, only the first {b.cap} of these {rowCount(b)} lines print. Put the ones that matter most first, or set Priority to “Always print” to keep them all.</p>}
      {b.type === 'list' && <AddByIsbn b={b} />}
      {b.type === 'feature' && <ArticlePics b={b} />}
      {b.type === 'feature' && <AutoPullNote b={b} />}
      {t.fields.map(name => <Field key={name} b={b} name={name} />)}
    </div>
  );
}

/* ---------- design ---------- */
function Sel({ label, value, onChange, options }) {
  return <label>{label}<select value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
}
export function Design() {
  const d = useApp(s => s.doc.design), m = useApp(s => s.doc.meta), busy = useApp(s => s.busy);
  const { setDesign, setMeta } = useApp.getState();
  const auto = d.auto !== false;
  const txt = (key, label) => <label>{label}<SmartInput value={m[key]} onChange={v => setMeta({ [key]: v })} /></label>;
  return (
    <div className="pane">
      <h2>Printing</h2>
      <div className="card">
        <Sel label="Print in" value={d.mode === 'color' ? 'color' : 'gray'} onChange={v => setDesign({ mode: v })} options={[['gray', 'Greyscale (black ink only)'], ['color', 'Colour (red accents, colour photos)']]} />
        <label className="chk" style={{ marginBottom: 0 }}><input type="checkbox" checked={d.images === 'hard'} onChange={e => setDesign({ images: e.target.checked ? 'hard' : 'gray' })} />High-contrast photos, for a photocopier</label>
      </div>
      <h2>Look</h2>
      <div className="themes" role="radiogroup" aria-label="Look">
        {LOOKS.map(l => <button key={l.id} role="radio" aria-checked={(d.look || 'classic') === l.id} className={'theme look' + ((d.look || 'classic') === l.id ? ' on' : '')} onClick={() => setDesign({ look: l.id, plate: 'auto', teasers: 'auto', ...l.set })}>
          <span className={'swatch lk-' + l.id} aria-hidden="true"><i /><b>{l.plate === 'caps' ? 'TT' : 'Tt'}</b><u>Head</u></span>
          <span><b>{l.name}</b><small>{l.note}</small></span>
        </button>)}
      </div>
      <div className="card" style={{ marginTop: 8 }}>
        <div className="note" style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--ink)' }}>Done for you, on every look:</div>
        {[['headFit', 'Size each headline by its length (short ones go big)'], ['autoPull', 'Pick a pull quote when the article has none'], ['labels', 'Name the section at the top of inside pages']].map(([k, l]) =>
          <label className="chk" key={k} style={{ marginBottom: 5 }}><input type="checkbox" checked={d[k] !== false} onChange={e => setDesign({ [k]: e.target.checked })} />{l}</label>)}
        <div className="two" style={{ marginTop: 6 }}>
          <Sel label="Teasers over the nameplate" value={d.teasers || 'auto'} onChange={v => setDesign({ teasers: v })} options={[['auto', `As the look has it (${lookOf(d).sky ? 'on' : 'off'})`], ['on', 'Always'], ['off', 'Never']]} />
          <Sel label="Nameplate lettering" value={d.plate || 'auto'} onChange={v => setDesign({ plate: v })} options={[['auto', `As the look has it (${lookOf(d).plate === 'black' ? 'blackletter' : lookOf(d).plate === 'own' ? 'its own' : 'capitals'})`], ['caps', 'Condensed capitals'], ['black', 'Blackletter']]} />
        </div>
        <span className="note">A look also sets body type, text edges and column lines, under Layout. Change any of them afterwards; choosing a look again resets them.</span>
      </div>
      <h2>Paper</h2>
      <div className="card">
        <Sel label="Printed on" value={d.paper || 'letter'} onChange={v => setDesign({ paper: v, cols: PAPERS[v].col })} options={Object.entries(PAPERS).map(([k, p]) => [k, p.name])} />
        {paperOf(d).rail && <Sel label="Front page" value={d.rail || 'auto'} onChange={v => setDesign({ rail: v })} options={[['auto', 'Automatic: a side rail of short items when it fills the sheet as well'], ['on', 'Always a side rail, when there are short items for it'], ['off', 'No side rail']]} />}
        <span className="note">Each size is laid out for itself: columns, headline sizes and margins change with the sheet. In the printer dialog choose the same paper and “Actual size”.{BOOKLET[d.paper || 'letter'] ? ` With more than two pages, Booklet PDF (top bar) sets these pages two to a sheet of ${BOOKLET[d.paper || 'letter']}, ready to fold and staple.` : ''}</span>
      </div>
      <h2>Ink</h2>
      <div className="themes" role="radiogroup" aria-label="Ink">
        {THEMES.map(t => <button key={t.id} role="radio" aria-checked={(d.theme || 'ink') === t.id} className={'theme' + ((d.theme || 'ink') === t.id ? ' on' : '')} onClick={() => setDesign({ theme: t.id })}>
          <span className={'swatch sw-' + t.id} aria-hidden="true"><i /><b>Aa</b><u /></span>
          <span><b>{t.name}</b><small>{t.note}</small></span>
        </button>)}
      </div>
      <div className="row" style={{ marginTop: 8 }}><button className="sm" title="Measures the black on each page and works out about what a run costs in ink. Copies and cartridge price are in Settings, under Printer." onClick={async () => { await useApp.getState().flush(); useApp.setState({ dialog: 'recipe', printed: { estimate: true } }); }}>What does a run cost in ink?</button></div>
      <h2>Length</h2>
      <div className="card">
        <Sel label="Pages" value={d.pages || 2} onChange={v => setDesign({ pages: Number(v) })} options={PAGE_CHOICES} />
        <span className="note">The article opens the issue and runs on for as many pages as it needs; everything else follows in the order of the Outline, each page filled before the next. Blocks pinned to the foot go to page one or the last page. Print double-sided, flipping on the long edge.</span>
      </div>
      <h2>Fit</h2>
      <div className="card">
        <label className="chk"><input type="checkbox" checked={auto} onChange={e => setDesign({ auto: e.target.checked })} />Lay the page out automatically</label>
        <span className="note" style={{ marginBottom: 10 }}>Tries to print everything at the largest readable size. It saves room in steps, mildest first, and only then holds blocks back. Nothing is rewritten. The result is explained at the top of the Outline tab.</span>
        <Sel label="Smallest text it may use" value={d.minPt || 8.5} onChange={v => setDesign({ minPt: Number(v) })} options={[[9, '9 pt (easy to read)'], [8.75, '8.75 pt'], [8.5, '8.5 pt (newspaper)'], [8.25, '8.25 pt'], [8, '8 pt (fits the most)']]} />
        <label className="chk" style={{ marginBottom: 8 }}><input type="checkbox" checked={d.mayGrow !== false} onChange={e => setDesign({ mayGrow: e.target.checked })} />When the issue runs short, fill the sheet: more air, larger text (to {d.maxPt || 11} pt) and larger headlines</label>
        <div className="note" style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--ink)' }}>To make room, it may:</div>
        {[['mayMast', 'Shrink the masthead'], ['mayPhotos', 'Make photos smaller'], ['mayPulls', 'Drop pull quotes'], ['mayReorder', 'Reorder blocks to pack the columns']].map(([k, l]) =>
          <label className="chk" key={k} style={{ marginBottom: 5 }}><input type="checkbox" checked={d[k] !== false} onChange={e => setDesign({ [k]: e.target.checked })} />{l}</label>)}
        <label style={{ marginTop: 8 }}>Text size: {d.bodyPt} pt{auto ? ' (set automatically)' : ''}<input type="range" min="8" max="11.5" step="0.25" value={d.bodyPt} disabled={auto} onChange={e => setDesign({ bodyPt: parseFloat(e.target.value) })} /></label>
      </div>
      <h2>Layout</h2>
      <div className="card">
        <div className="two">
          <Sel label="Columns" value={d.cols} onChange={v => setDesign({ cols: Number(v) })} options={paperOf(d).cols.map(n => [n, n + (n === 1 ? ' column' : ' columns')])} />
          <Sel label={'Spacing' + (auto ? ' (automatic)' : '')} value={d.density} onChange={v => setDesign({ density: v })} options={[['compact', 'Compact'], ['regular', 'Regular'], ['roomy', 'Roomy']]} />
        </div>
        <div className="two">
          <Sel label="Text edges" value={d.align} onChange={v => setDesign({ align: v })} options={[['justify', 'Justified'], ['left', 'Ragged right']]} />
          <Sel label="Column lines" value={d.rules} onChange={v => setDesign({ rules: v })} options={[['on', 'On'], ['off', 'Off']]} />
        </div>
        <Sel label="Body type" value={d.type} onChange={v => setDesign({ type: v })} options={[...(lookOf(d).text ? [['look', "The look's own (" + lookOf(d).text.split("'")[1] + ')']] : []), ['sans', 'Sans (Inter)'], ['serif', 'Serif (Source Serif)']]} />
      </div>
      <h2>Masthead</h2>
      <div className="card">
        {txt('name', 'Flyer name')}
        <div className="two">{txt('issue', 'Issue number')}{txt('date', 'Date line')}</div>
        {txt('strap', 'Top strap')}
        {txt('tagline', 'Tagline')}
        <Sel label={'Masthead size' + (auto && d.mayMast !== false ? ' (automatic)' : '')} value={d.mast} onChange={v => setDesign({ mast: v })} options={[['large', 'Large'], ['compact', 'Compact (more room for stories)']]} />
        <label>Logo beside the name<span className="row" style={{ marginTop: 3 }}>
          <button className="sm" onClick={async e => { e.preventDefault(); const url = await pickImage(); if (url) setMeta({ logo: url }); }}>{m.logo ? 'Replace logo' : 'Upload logo'}</button>
          {m.logo && <button className="sm ghost" onClick={e => { e.preventDefault(); setMeta({ logo: '' }); }}>Remove</button>}
        </span></label>
        {txt('footer', 'Footer line')}
      </div>
    </div>
  );
}

/* ---------- store log ---------- */
export function Log() {
  const log = useApp(s => s.log), issue = useApp(s => s.doc.meta.issue);
  const { addLog, removeLog, logToOverheard, logToPicture, markLog } = useApp.getState();
  const [text, setText] = useState('');
  const [image, setImage] = useState('');
  const [all, setAll] = useState(false);
  const add = async () => { if (!text.trim() && !image) return; if (await addLog(text, image)) { setText(''); setImage(''); } };
  const shown = all ? log : log.filter(e => !e.usedIn);
  const used = log.length - log.filter(e => !e.usedIn).length;
  return (
    <div className="pane">
      <h2>Store log</h2>
      <p className="note" style={{ marginTop: 0, marginBottom: 8 }}>Note things as they happen: what a customer said, what sold out, who came in, what went wrong at the signing. One line is enough. Issues and interviews are built from these.</p>
      <textarea rows={3} value={text} placeholder="“Do you have anything scarier?” (woman buying four Kings)" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }} />
      <div className="row" style={{ margin: '6px 0 14px' }}>
        <button className="sm primary" disabled={!text.trim() && !image} onClick={add}>Add note</button>
        <button className="sm" onClick={async () => { const url = await pickImage(); if (url) setImage(url); }}>{image ? 'Picture attached' : 'Attach a picture'}</button>
        {image && <button className="sm ghost" onClick={() => setImage('')}>Remove</button>}
      </div>
      {shown.length === 0 && <p className="empty">{log.length ? 'Every note has been used.' : 'Nothing logged yet.'}</p>}
      {shown.map(e => (
        <div className="ni" key={e.id}>
          {e.image && <img src={e.image} alt="" style={{ maxWidth: '100%', maxHeight: 120, display: 'block', marginBottom: 6 }} />}
          {e.text && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{e.text}</p>}
          <small>{new Date(e.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{e.usedIn && <> · used in {e.usedIn}</>}</small>
          <div className="row" style={{ marginTop: 6 }}>
            {e.text && <button className="sm" onClick={() => logToOverheard(e)}>To Overheard</button>}
            {e.image && <button className="sm" onClick={() => logToPicture(e)}>Place picture</button>}
            {e.usedIn ? <button className="sm ghost" onClick={() => markLog([e.id], '')}>Mark unused</button> : <button className="sm ghost" onClick={() => markLog([e.id], 'No. ' + issue)}>Mark used</button>}
            <button className="sm ghost" onClick={() => removeLog(e.id)}>Delete</button>
          </div>
        </div>
      ))}
      {used > 0 && <button className="link" style={{ marginTop: 10, fontSize: 12 }} onClick={() => setAll(!all)}>{all ? 'Hide used notes' : `Show ${used} used note${used > 1 ? 's' : ''}`}</button>}
    </div>
  );
}

/* ---------- news desk ---------- */
const TOPICS = [
  ['Horror book headlines', () => 'horror fiction books: notable new releases, deals and acquisitions, bestseller news and widely discussed titles'],
  ['Horror author news', p => `news about these horror authors: ${p.authors}. New books, announcements, adaptations, tours and interviews`],
  ['Publishing industry', () => 'book publishing and bookselling industry news that matters to independent bookstores, especially horror, thriller and true crime'],
  ['Books coming soon', () => 'horror, thriller and true crime books scheduled for publication in the next 60 days, with publication dates'],
  ['Screen adaptations', () => 'film and television adaptations of horror and thriller novels: announcements, casting, trailers and release dates'],
  ['Awards and lists', () => 'horror and thriller book awards and best-of lists, such as the Bram Stoker Awards and Shirley Jackson Awards'],
  ['True crime books', () => 'true crime books: notable new releases, announcements and news'],
  ['Philadelphia book scene', () => 'bookstore, author event and literary news in Philadelphia']
];
function AuthorWatch() {
  const w = useApp(s => s.watch), busy = useApp(s => s.watchBusy), err = useApp(s => s.watchError), profile = useApp(s => s.settings.profile);
  const { setProfile, loadWatch, watchBlock, watchToList, watchToReview } = useApp.getState();
  const [name, setName] = useState('');
  const [open, setOpen] = useState(null);
  const [stock, setStock] = useState({});
  const names = String(profile.authors || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  const add = () => { const n = name.trim(); if (n && !names.some(x => x.toLowerCase() === n.toLowerCase())) setProfile({ authors: [...names, n].join(', ') }); setName(''); };
  const drop = n => setProfile({ authors: names.filter(x => x !== n).join(', ') });
  const inStore = async b => {
    if (!b.isbn) return;
    setStock(s => ({ ...s, [b.isbn]: 'Looking…' }));
    try { const d = await api.isbn(b.isbn); setStock(s => ({ ...s, [b.isbn]: /catalog/i.test(d.source) ? 'In your store catalog' + (d.price ? ', ' + d.price : '') + '.' : 'Not found in your store catalog (this edition).' })); }
    catch (e) { setStock(s => ({ ...s, [b.isbn]: e.message })); }
  };
  const total = w ? w.authors.reduce((n, a) => n + a.books.length, 0) : 0;
  return (<>
    <h2 style={{ marginTop: 0 }}>Your authors</h2>
    <p className="note" style={{ marginTop: 0 }}>The newest and upcoming books by the authors you follow, checked once a day against Open Library. No AI and no key. {w?.checkedAt ? 'Last checked ' + new Date(w.checkedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '.' : ''}</p>
    {err && <p className="keymsg bad" role="status">{err}</p>}
    <div className="row" style={{ marginBottom: 10 }}>
      <button className="sm primary" disabled={!total} onClick={watchBlock}>Put them in the issue</button>
      <button className="sm" disabled={busy || !names.length} onClick={() => loadWatch(true)}>{busy ? 'Checking…' : 'Check now'}</button>
    </div>
    {(w ? w.authors : names.map(n => ({ name: n, books: [] }))).map(a => (
      <div className="wa" key={a.name}>
        <div className="wah"><button className="link" aria-expanded={open === a.name} onClick={() => setOpen(open === a.name ? null : a.name)}><b>{a.name}</b></button>
          <span className="note">{a.failed ? 'not reached' : a.books.length ? a.books[0].title + ' (' + a.books[0].year + ')' : busy ? '…' : 'nothing recent'}</span>
          {a.books.some(b => b.fresh) && <span className="badge">new</span>}
          <button className="x" aria-label={'Stop following ' + a.name} title="Stop following" onClick={() => drop(a.name)}>×</button></div>
        {open === a.name && a.books.map(b => (
          <div className="wb" key={b.title}>
            <div><i>{b.title}</i> <span className="note">{b.upcoming ? 'coming ' + b.year : b.year}{b.authors !== a.name ? ', with ' + b.authors.split(', ').filter(x => x !== a.name).join(', ') : ''}</span></div>
            <div className="row" style={{ marginTop: 4 }}>
              <button className="sm" onClick={() => watchToList(b, a.name)}>Add to book list</button>
              <button className="sm" onClick={() => watchToReview(b, a.name)}>Start a review</button>
              {b.isbn && <button className="sm ghost" onClick={() => inStore(b)}>In my store?</button>}
            </div>
            {stock[b.isbn] && b.isbn && <p className="keymsg" role="status">{stock[b.isbn]}</p>}
          </div>
        ))}
        {open === a.name && !a.books.length && <p className="note wb">No book from this year or last is listed for this name. Check the spelling matches the name on the cover.</p>}
      </div>
    ))}
    <label style={{ marginTop: 8 }}>Follow another author<span className="row tight">
      <input type="text" value={name} placeholder="Name as it appears on the cover" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
      <button className="sm" disabled={!name.trim()} onClick={add}>Follow</button>
    </span></label>
  </>);
}
export function News() {
  const news = useApp(s => s.news), busy = useApp(s => s.busy), profile = useApp(s => s.settings.profile), days = useApp(s => s.newsDays);
  const ago = n => n.undated ? 'No date on the page: check it is current' : n.age === 0 ? 'Today' : n.age === 1 ? 'Yesterday' : n.age < 14 ? n.age + ' days ago' : n.age < 60 ? Math.round(n.age / 7) + ' weeks ago' : Math.round(n.age / 30) + ' months ago';
  const { getNews, addBrief, send } = useApp.getState();
  const [q, setQ] = useState('');
  const [added, setAdded] = useState({});
  const go = () => { if (q.trim()) getNews(q.trim(), q.trim()); };
  return (
    <div className="pane">
      <AuthorWatch />
      <h2>News search (uses AI)</h2>
      <p className="warn">Search results and AI write-ups can be wrong or out of date. Open the source and check names, dates and facts before you print.</p>
      <Sel label="How recent" value={days} onChange={v => useApp.setState({ newsDays: Number(v) })} options={[[7, 'The last week'], [14, 'The last 2 weeks'], [30, 'The last month'], [60, 'The last 2 months']]} />
      <span className="note" style={{ margin: '-6px 0 10px' }}>Older articles are left out unless they bear on this issue, such as a book or film arriving this month.</span>
      <div className="topics">{TOPICS.map(([label, fn]) => <button key={label} disabled={!!busy} onClick={() => { setAdded({}); getNews(label, fn(profile)); }}>{label}</button>)}</div>
      <label>Any other topic<span className="row tight">
        <input type="text" value={q} placeholder="A publisher, a title, local horror events" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
        <button className="sm" disabled={!!busy} onClick={go}>Search</button>
      </span></label>
      {news.items.length > 0 && <h2>{news.label}</h2>}
      {news.items.length > 0 && news.old > 0 && <p className="note" style={{ marginTop: -4 }}>{news.old} older article{news.old > 1 ? 's' : ''} left out.</p>}
      {news.items.map((n, i) => (
        <div className="ni" key={i}>
          <b>{n.headline}</b><p>{n.summary}</p>
          <small><b className={n.why || n.undated ? 'agew' : 'age'}>{ago(n)}</b>{n.why ? ' — kept because: ' + n.why : ''}<br />{[n.source, n.date].filter(Boolean).join(', ')}{n.url && <> — <a href={n.url} target="_blank" rel="noopener noreferrer">Open source</a></>}</small>
          <div className="row" style={{ marginTop: 6 }}>
            <button className="sm" disabled={added[i]} onClick={() => { addBrief(n); setAdded({ ...added, [i]: true }); }}>{added[i] ? 'Added' : 'Add as brief'}</button>
            <button className="sm" disabled={!!busy} onClick={() => send(`Add an article block (kicker "News", about 120 words) about this story, placed where it fits best. Use web search to open the source and confirm the facts first, and name the outlet in the text. If you cannot confirm it, change nothing and say so.\nHeadline: ${n.headline}\nSummary: ${n.summary}\nSource: ${n.source}\nPublished: ${n.date || 'unknown'}\nLink: ${n.url}`, { show: 'Write up: ' + n.headline, toast: true })}>Write it up</button>
          </div>
        </div>
      ))}
    </div>
  );
}
