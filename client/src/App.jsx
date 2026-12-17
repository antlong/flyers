import { useEffect, useRef, useState, useCallback } from 'react';
import TestSheet from './paper/TestSheet.jsx';
import { ArtDialog, HistoryDialog, RecipeDialog, FactsDialog, ReadDialog, SheetDialog } from './ui/dialogs.jsx';
import { blockWords, blockHasGap, TYPES, preflight, pageName, BOOKLET, paperOf } from '@shared/blocks.js';
import { useApp, setPaperEl, setMeasureEl } from './store.js';
import { api } from './api.js';
import { Paper, roughFilter } from './paper/Paper.jsx';
import { Outline, Stories, Inspector, Design, News, Log, Menu } from './ui/panels.jsx';
import { TrimDialog } from './ui/trim.jsx';
import { SignIn, Setup, Invite, AccountDialog, TeamDialog } from './ui/auth.jsx';
import { Assistant, BuildDialog, SettingsDialog, InterviewDialog, PasteDialog, LinkDialog } from './ui/assistant.jsx';

function useMedia(q) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q); const h = () => set(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, [q]);
  return on;
}

/* ---------- print route: paper only, used by PDF export ---------- */
// A picture greyed by a filter is drawn by the browser onto a see-through sheet, and a PDF that
// carries see-through parts can print with fine white lines across it. So before the page is
// printed, each picture is greyed for real: drawn once with the same filter into a plain image,
// at 300 dots to the inch for the size it prints at, and shown without any filter.
async function bakeTones() {
  await Promise.all([...document.querySelectorAll('.page img.tone')].map(async im => {
    try {
      const filter = getComputedStyle(im).filter;
      if (!filter || filter === 'none' || !im.naturalWidth || !im.naturalHeight) return;
      const box = im.getBoundingClientRect();
      const need = Math.max(box.width * 300 / 96 / im.naturalWidth, box.height * 300 / 96 / im.naturalHeight);
      const k = Math.min(1, Math.max(need, 0.05));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.filter = filter;
      g.drawImage(im, 0, 0, c.width, c.height);
      // A picture from another site cannot be read back; it throws here and keeps its filter. The PDF is cleaned afterwards either way.
      const blob = await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('empty')), 'image/png'); } catch (e) { rej(e); } });
      const url = URL.createObjectURL(blob);
      await new Promise(res => { im.onload = im.onerror = res; im.src = url; });
      im.style.filter = 'none';
      im.dataset.baked = '1';
    } catch {}
  }));
}
// Rough Cut: the worn headlines are a live filter on screen, and a filter in a
// PDF means see-through parts that printing programs cut into strips. So each
// one is redrawn here as an opaque picture at 600 dots an inch and laid over
// the type it replaces. The letters are placed exactly where the page set them.
const BAKE = [['.look-roughcut .mast-name span', 'rc-press'], ['.look-roughcut .feat-head h2, .look-roughcut .lead-head.span h2, .look-roughcut .story.lead h2', 'rc-worn']];
export async function bakeType(root = document) {
  const S = 600 / 96, PAD = 5;
  let defs = null, n = 0;
  for (const [sel, fid] of BAKE) for (const el of root.querySelectorAll(sel)) {
    try {
      const page = el.closest('.page'); if (!page || el.dataset.baked) continue;
      const box = el.getBoundingClientRect(), pb = page.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.style.position = 'absolute';
        defs.innerHTML = '<defs>' + roughFilter('rc-press', S) + roughFilter('rc-worn', S) + '</defs>';
        document.body.appendChild(defs);
      }
      const W = Math.ceil((box.width + PAD * 2) * S), H = Math.ceil((box.height + PAD * 2) * S);
      const ink = document.createElement('canvas'); ink.width = W; ink.height = H;
      const g = ink.getContext('2d'); g.scale(S, S); g.fillStyle = '#000'; g.textBaseline = 'alphabetic';
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
      for (let node; (node = walk.nextNode());) {
        const cs = getComputedStyle(node.parentElement), up = cs.textTransform === 'uppercase', t = node.data;
        g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
        const asc = g.measureText('H').fontBoundingBoxAscent;
        // Split the text into the lines the page broke it into.
        let run = null; const runs = [];
        for (let i = 0; i < t.length; i++) {
          r.setStart(node, i); r.setEnd(node, i + 1);
          const q = r.getClientRects()[0]; if (!q || (!q.width && /\s/.test(t[i]))) continue;
          if (!run || Math.abs(q.top - run.top) > 2) { if (/\s/.test(t[i])) continue; runs.push(run = { top: q.top, left: q.left, s: '' }); }
          run.s += t[i];
        }
        for (const u of runs) g.fillText(up ? u.s.trimEnd().toUpperCase() : u.s.trimEnd(), u.left - box.left + PAD, u.top - box.top + PAD + asc);
      }
      const out = document.createElement('canvas'); out.width = W; out.height = H;
      const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, W, H);
      o.filter = `url(#${fid}-x)`; o.drawImage(ink, 0, 0); o.filter = 'none';
      // Paper stays pure white and ink pure black, so no faint box prints around the letters.
      const px = o.getImageData(0, 0, W, H), d = px.data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
        const v = d[i] > 228 ? 255 : d[i] < 28 ? 0 : d[i]; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
        if (v < 255) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) continue;
      // Only the inked part is kept, so the picture never sits over the lines above and below it.
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1, cut = document.createElement('canvas'); cut.width = cw; cut.height = ch;
      cut.getContext('2d').putImageData(px, -x0, -y0, x0, y0, cw, ch);
      const blob = await new Promise((res, rej) => cut.toBlob(b => b ? res(b) : rej(new Error('empty')), 'image/png'));
      const im = new Image(); im.className = 'bakedtype'; im.alt = '';
      await new Promise(res => { im.onload = im.onerror = res; im.src = URL.createObjectURL(blob); });
      Object.assign(im.style, { left: box.left - pb.left - PAD + x0 / S + 'px', top: box.top - pb.top - PAD + y0 / S + 'px', width: cw / S + 'px', height: ch / S + 'px' });
      page.appendChild(im);
      el.style.visibility = 'hidden'; el.dataset.baked = '1'; n++;
    } catch {}
  }
  return n;
}
function PrintView({ id }) {
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.issue(id).then(setDoc).catch(e => setErr(e.message)); }, [id]);
  useEffect(() => {
    if (!doc) return;
    let live = true;
    (async () => {
      if (document.fonts?.ready) await document.fonts.ready;
      await Promise.all([...document.images].map(im => im.complete ? null : new Promise(r => { im.onload = im.onerror = r; })));
      await bakeTones();
      await document.fonts?.ready;
      // The nameplate refits itself once its typeface arrives; draw the pictures only after that has settled.
      for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
      await bakeType();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!live) return;
      window.__FLYER_READY = true;
      if (new URLSearchParams(location.search).has('print')) window.print();
    })();
    return () => { live = false; };
  }, [doc]);
  if (err) return <p style={{ padding: 24 }}>{err}</p>;
  return doc ? <Paper doc={doc} /> : null;
}

// Two people saved the same issue. Nothing is lost either way: the version not chosen stays in Earlier versions.
function Conflict() {
  const conflict = useApp(s => s.conflict);
  if (!conflict) return null;
  return (
    <div className="conflict" role="alertdialog" aria-label="This issue changed">
      <p><b>{conflict}</b> Your changes in this window are not saved yet.</p>
      <div className="row"><button onClick={() => useApp.getState().takeTheirs()}>Load their version</button><button className="primary" onClick={() => useApp.getState().keepMine()}>Keep mine</button></div>
      <p className="note">Whichever you do not choose stays in Earlier versions.</p>
    </div>
  );
}

/* ---------- top bar ---------- */
async function exportPDF(booklet = false) {
  const s = useApp.getState();
  if (s.busy) return;
  const st = await s.layout();
  const warn = [];
  st.forEach((p, i) => { if (p.over) warn.push(`${pageName(i, s.doc.design.pages || 2, true)} runs off the sheet.`); });
  if (st.length > (s.doc.design.pages || 2)) warn.push(`The issue runs to ${st.length} pages, more than the ${s.doc.design.pages || 2} set in Design.`);
  const gaps = s.doc.blocks.filter(b => !b.off && blockHasGap(b)).length;
  if (gaps) warn.push(`${gaps} block${gaps > 1 ? 's still have' : ' still has'} a [gap] to fill.`);
  for (const c of preflight(s.doc)) warn.push(c.text);
  if (warn.length && !confirm('Before you print:\n\n• ' + warn.join('\n• ') + '\n\nExport anyway?')) return;
  await s.flush();
  if (!s.browser) { window.open(`/print/${s.doc.id}?print=1`, '_blank'); return; }
  useApp.setState({ busy: 'Rendering the PDF…' });
  try {
    const r = await fetch(`/api/issues/${s.doc.id}/pdf` + (booklet ? '?booklet=1' : ''));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'PDF export failed.');
    const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'flyer.pdf';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob()); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    useApp.setState({ dialog: 'recipe', printed: { name, booklet, sheets: Number(r.headers.get('x-sheets')) || 0, blanks: Number(r.headers.get('x-blanks')) || 0, check: (() => { try { return JSON.parse(r.headers.get('x-print-check') || 'null'); } catch { return null; } })() } });
  } catch (e) { s.say(e.message); } finally { useApp.setState({ busy: null }); }
}

function TopBar() {
  const issues = useApp(s => s.issues), doc = useApp(s => s.doc), saveState = useApp(s => s.saveState), user = useApp(s => s.user);
  const canUndo = useApp(s => s.past.length > 0), canRedo = useApp(s => s.future.length > 0), busy = useApp(s => s.busy);
  const hasKey = useApp(s => s.settings.hasKey), browser = useApp(s => s.browser);
  const paper = doc.design.paper || 'letter', pagesSet = doc.design.pages || 2;
  const { open, createIssue, deleteIssue, undo, redo } = useApp.getState();
  const label = i => `No. ${i.issue || '?'}${i.date ? ', ' + i.date : ''}`;
  return (
    <div className="top">
      <h1>Flyer <span>†</span> Builder</h1>
      <select aria-label="Issue" value={doc.id} disabled={!!busy} onChange={e => open(e.target.value)}>
        {issues.map(i => <option key={i.id} value={i.id}>{i.id === doc.id ? label({ issue: doc.meta.issue, date: doc.meta.date }) : label(i)}</option>)}
      </select>
      <Menu label="Issue">
        <button onClick={() => createIssue('next')}>Next issue (copy, number + 1)</button>
        <button onClick={() => createIssue('copy')}>Duplicate this issue</button>
        <button onClick={() => createIssue('starter')}>New from starter</button>
        <button onClick={() => createIssue('blank')}>New blank</button>
        <button onClick={() => useApp.setState({ dialog: 'history' })}>Earlier versions…</button>
        <button className="danger" onClick={() => { if (confirm('Delete this issue? It can be brought back from Earlier versions.')) deleteIssue(); }}>Delete this issue</button>
      </Menu>
      <span className="sep" />
      <button disabled={!canUndo || !!busy} onClick={undo} title="Undo (Ctrl+Z)">Undo</button>
      <button disabled={!canRedo || !!busy} onClick={redo} title="Redo (Ctrl+Shift+Z)">Redo</button>
      <span className="gap" />
      <span className={'save ' + saveState} role="status">{{ saved: 'Saved', dirty: 'Saving…', saving: 'Saving…', error: 'Not saved', conflict: 'Not saved' }[saveState]}</span>
      {user?.role === 'viewer' && <span className="save" title="Your account can read and export. Changes you make here are not saved.">View only</span>}
      {(user?.role === 'owner' || user?.role === 'editor') && <button onClick={() => useApp.setState({ dialog: 'team' })}>Team</button>}
      {user?.role === 'owner' && <button onClick={() => useApp.setState({ dialog: 'settings' })}>Settings</button>}
      <button onClick={() => useApp.setState({ dialog: 'account' })} title="Your password, and signing out">{user?.name || 'Account'}</button>
      <button className="primary" disabled={!!busy} onClick={() => useApp.setState({ dialog: 'paste' })}>Paste article</button>
      <button disabled={!!busy} onClick={() => exportPDF(false)}>Export PDF</button>
      {browser && BOOKLET[paper] && pagesSet > 2 && <button disabled={!!busy} title={`Pages two to a sheet of ${BOOKLET[paper]}, in fold order. Print double-sided, flip on the short edge, fold and staple.`} onClick={() => exportPDF(true)}>Booklet PDF</button>}
    </div>
  );
}

/* ---------- live preview ---------- */
function Preview() {
  const doc = useApp(s => s.doc), stats = useApp(s => s.stats), selectedId = useApp(s => s.selectedId);
  const guides = useApp(s => s.guides), zoomMode = useApp(s => s.zoom), busy = useApp(s => s.busy);
  const { select, layout, remeasure, fitPages, fillGaps } = useApp.getState();
  const trial = useApp(s => s.trial), info = useApp(s => s.layoutInfo), auto = doc.design.auto !== false;
  const measureRef = useCallback(el => setMeasureEl(el), []);
  const working = useApp(s => s.layoutBusy);
  const desk = useRef(null);
  const [zoom, setZoom] = useState(1);
  const paperRef = useCallback(el => setPaperEl(el), []);

  useEffect(() => {
    const el = desk.current; if (!el) return;
    const fit = () => {
      const w = el.clientWidth - 48, h = el.clientHeight - 48;
      const z = zoomMode === '100' ? 1 : zoomMode === 'page' ? Math.min(w / 816, h / 1056) : w / 816;
      setZoom(Math.max(0.25, Math.min(1.5, z)));
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [zoomMode]);
  // Re-measure the real layout whenever the document or the zoom changes.
  useEffect(() => { layout(); }, [doc, zoom, layout]);
  // Every change to the issue lays the page out again after a short pause.
  useEffect(() => { useApp.getState().scheduleLayout(); }, [doc]);
  useEffect(() => { const el = desk.current; const h = () => remeasure(); el.addEventListener('load', h, true); return () => el.removeEventListener('load', h, true); }, [remeasure]);

  const total = doc.blocks.reduce((n, b) => n + (b.off ? 0 : blockWords(b)), 0);
  const held = doc.blocks.filter(b => b.off);
  const gaps = doc.blocks.filter(b => !b.off && blockHasGap(b)).length;
  const over = stats.some(p => p.over), roomy = stats.some(p => !p.over && p.free > 0.15);
  return (
    <div className="center">
      {busy && <div className="busy" role="status"><i />{busy}</div>}
      <div className="status">
        {stats.map((p, i) => (
          <span key={i} className={'meter' + (p.over ? ' bad' : '')} title={p.over ? 'Runs off the sheet' : Math.round(p.free * 100) + '% of this side is empty'}>
            {pageName(i, doc.design.pages || 2, true)}<i><b style={{ width: (p.over ? 100 : Math.round((1 - p.free) * 100)) + '%' }} /></i>{p.over ? 'over' : Math.round((1 - p.free) * 100) + '%'}
          </span>
        ))}
        {stats.length > (doc.design.pages || 2) && <span className="chip warn">More pages than the {doc.design.pages || 2} set in Design</span>}
        {gaps > 0 && <span className="chip warn">{gaps} gap{gaps > 1 ? 's' : ''} to fill</span>}
        <span className="chip">{total} words</span>
        {doc.blocks.some(b => b.type === 'feature' && b.split > 0) && <span className="chip">Article carries over</span>}
        {held.length > 0 && <span className="chip warn" title="Not printed in this issue. Unfilled placeholders return when you fill them in; the rest return when there is room.">Held back: {held.map(b => TYPES[b.type].label).join(', ')}</span>}
        {working && <span className="chip">Laying out…</span>}
        {auto && info && !info.ok && info.tooLong > 0 && <span className="chip warn">Too long: cut about {info.tooLong} words</span>}
        {over && !auto && <button className="sm primary" disabled={!!busy} onClick={fitPages}>Fix the fit</button>}
        {!over && roomy && <button className="sm" disabled={!!busy} onClick={fillGaps}>Fill empty space</button>}
        <span className="gap" />
        {[['width', 'Fit width'], ['page', 'Whole page'], ['100', '100%']].map(([v, l]) => <button key={v} className={'sm' + (zoomMode === v ? ' on' : '')} onClick={() => useApp.setState({ zoom: v })}>{l}</button>)}
        <button className={'sm' + (guides ? ' on' : '')} onClick={() => useApp.setState({ guides: !guides })}>Guides</button>
      </div>
      <div className="desk" ref={desk} onClick={() => select(null)}>
        <Paper ref={paperRef} doc={doc} live selectedId={selectedId} onSelect={select} stats={stats} guides={guides} zoom={zoom} />
        <div className="offstage" aria-hidden="true"><Paper ref={measureRef} doc={trial || doc} /></div>
      </div>
    </div>
  );
}

function Tabs({ tabs, value, onChange }) {
  const fresh = useApp(s => s.watch?.fresh || 0);
  return <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>{l}{k === 'news' && fresh > 0 && <span className="badge" title={fresh + ' new from your authors'}>{fresh}</span>}</button>)}</div>;
}
const PANELS = { outline: Outline, stories: Stories, log: Log, design: Design, news: News, block: Inspector, assistant: Assistant };
const LEFT = [['outline', 'Outline'], ['stories', 'Stories'], ['log', 'Log'], ['design', 'Design'], ['news', 'News']];
const RIGHT = [['assistant', 'Assistant'], ['block', 'Block']];

function Editor() {
  const narrow = useMedia('(max-width:1180px)');
  const dialog = useApp(s => s.dialog), toast = useApp(s => s.toast), right = useApp(s => s.panel);
  const [left, setLeft] = useState('outline');
  const setRight = panel => useApp.setState({ panel });
  useEffect(() => {
    const k = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? useApp.getState().redo() : useApp.getState().undo(); }
      if (e.key === 'Escape') useApp.getState().select(null);
      if (e.key === 'Delete' && useApp.getState().selectedId && !useApp.getState().busy && !useApp.getState().dialog) { const st = useApp.getState(); const b = st.doc.blocks.find(x => x.id === st.selectedId); st.removeBlock(st.selectedId); st.say((TYPES[b?.type]?.label || 'Block') + ' removed. Ctrl+Z brings it back.'); }
    };
    const leave = () => { useApp.getState().flush(); useApp.getState().flushProfile(); };
    window.addEventListener('keydown', k); window.addEventListener('beforeunload', leave);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('beforeunload', leave); };
  }, []);
  const rightTabs = narrow ? [...RIGHT, ...LEFT] : RIGHT;
  const R = PANELS[rightTabs.some(t => t[0] === right) ? right : 'assistant'];
  const L = PANELS[left];
  return (
    <div className="app">
      <TopBar />
      <div className={'work' + (narrow ? ' narrow' : '')}>
        {!narrow && <aside className="rail left"><Tabs tabs={LEFT} value={left} onChange={setLeft} /><L /></aside>}
        <Preview />
        <aside className="rail right"><Tabs tabs={rightTabs} value={rightTabs.some(t => t[0] === right) ? right : 'assistant'} onChange={setRight} /><R /></aside>
      </div>
      {dialog === 'build' && <BuildDialog />}
      {dialog === 'paste' && <PasteDialog />}
      {dialog === 'link' && <LinkDialog />}
      {dialog === 'interview' && <InterviewDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'account' && <AccountDialog />}
      {dialog === 'trim' && <TrimDialog />}
      {dialog === 'team' && <TeamDialog />}
      <Conflict />
      {dialog === 'art' && <ArtDialog />}
      {dialog === 'history' && <HistoryDialog />}
      {dialog === 'recipe' && <RecipeDialog />}
      {dialog === 'facts' && <FactsDialog />}
      {dialog === 'read' && <ReadDialog />}
      {dialog === 'sheet' && <SheetDialog />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

export default function App() {
  const print = /^\/print\/([a-z0-9-]+)/.exec(location.pathname);
  const sheet = /^\/testsheet\/(letter|legal|tabloid)$/.exec(location.pathname);
  const invite = /^\/invite\/([\w-]{20,80})$/.exec(location.pathname);
  const phase = useApp(s => s.phase), error = useApp(s => s.error);
  const [gate, setGate] = useState(print || sheet || invite ? 'skip' : 'ask');
  useEffect(() => {
    if (gate !== 'ask') return;
    api.me().then(m => { if (m.user) { setGate('in'); useApp.getState().init(); } else setGate(m.setup === 'open' ? 'setup' : m.setup ? 'setupcode' : 'signin'); }, e => useApp.setState({ phase: 'error', error: e.message }));
  }, []);
  if (sheet) return <TestSheet paper={sheet[1]} />;
  if (print) return <PrintView id={print[1]} />;
  if (invite) return <Invite token={invite[1]} />;
  if (gate === 'signin') return <SignIn />;
  if (gate === 'setup' || gate === 'setupcode') return <Setup needCode={gate === 'setupcode'} />;
  if (phase === 'loading') return <div className="splash"><div><h1>Flyer Builder</h1><p className="note">Opening your issues…</p></div></div>;
  if (phase === 'error') return <div className="splash"><div><h1>Could not start</h1><p>{error}</p><button onClick={() => location.reload()}>Try again</button></div></div>;
  return <Editor />;
}
