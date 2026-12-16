import React, { useEffect, useState } from 'react';
import { useApp } from '../store.js';
import { api } from '../api.js';
import { Dialog } from './assistant.jsx';
import { uploadFile } from './panels.jsx';
import { TYPES, BOOKLET, paperOf, pageName, blockTitle, targetOf } from '@shared/blocks.js';
import { blockFacts, KINDS, assignmentSheet, inkCost } from '@shared/desk.js';
import { insertPhoto } from '@shared/article.js';

/* ---------- public-domain art from a museum's open collection ---------- */
export function ArtDialog() {
  const target = useApp(s => s.artFor);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const close = () => useApp.setState({ dialog: null, artFor: null });
  const search = async (offset = 0) => {
    if (q.trim().length < 2) return;
    setBusy('Searching the museum…'); setErr('');
    try { const r = await api.art(q, all, offset); setRes(offset ? { ...r, items: [...res.items, ...r.items] } : r); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const use = async it => {
    setBusy('Fetching the picture…'); setErr('');
    try {
      const r = await fetch('/api/art/image?url=' + encodeURIComponent(it.image));
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The picture could not be fetched.');
      const blob = await r.blob();
      const url = await uploadFile(new File([blob], 'museum.jpg', { type: blob.type || 'image/jpeg' }));
      if (!url) throw new Error('The picture could not be stored.');
      const st = useApp.getState(), b = st.doc.blocks.find(x => x.id === target.id);
      if (!b) throw new Error('That block is gone.');
      useApp.setState({ coalesce: { key: null, at: 0 } });
      if (target.field === 'body') st.updateBlock(b.id, { body: insertPhoto(b.body, url, it.credit).body });
      else {
        const fields = TYPES[b.type].fields, patch = { [target.field]: url };
        if (fields.includes('credit')) patch.credit = it.credit; else if (fields.includes('caption') && !b.caption) patch.caption = it.credit;
        st.updateBlock(b.id, patch);
      }
      st.say('Picture added, with its credit line. Keep the credit: it is how readers know where it came from.');
      close();
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  return (
    <Dialog title="Find public-domain art" onClose={close}
      lede="Searches The Metropolitan Museum of Art’s open collection. Only works the museum marks as public domain are shown. Engravings, woodcuts and etchings are pure black line, so they print cleanly.">
      <div className="row tight">
        <input type="text" autoFocus value={q} placeholder="skeleton, raven, graveyard, witch, haunted house…" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') search(0); }} />
        <button className="primary sm" disabled={!!busy || q.trim().length < 2} onClick={() => search(0)}>Search</button>
      </div>
      <label className="chk" style={{ marginTop: 8 }}><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Include paintings, photographs and objects (these print as grey photographs)</label>
      {busy && <p className="note" role="status">{busy}</p>}
      {err && <p className="keymsg bad" role="status">{err}</p>}
      {res && !res.items.length && !busy && <p className="note">Nothing found for that. Try a plainer word.</p>}
      {res && res.items.length > 0 && <>
        <p className="note">{res.total.toLocaleString()} works match. Click one to use it.</p>
        <div className="artgrid">{res.items.map(it => (
          <button key={it.id} className="artcard" disabled={!!busy} onClick={() => use(it)} title={it.credit}>
            <img src={it.thumb} alt="" loading="lazy" /><b>{it.title}</b><small>{[it.artist, it.date].filter(Boolean).join(', ')}</small>
          </button>
        ))}</div>
        {res.next < res.total && <div className="row" style={{ marginTop: 8 }}><button className="sm" disabled={!!busy} onClick={() => search(res.next)}>Show more</button></div>}
      </>}
      <div className="foot"><button onClick={close}>Close</button></div>
    </Dialog>
  );
}

/* ---------- earlier versions and deleted issues ---------- */
const when = t => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export function HistoryDialog() {
  const doc = useApp(s => s.doc);
  const [list, setList] = useState(null);
  const [gone, setGone] = useState([]);
  const close = () => useApp.setState({ dialog: null });
  const load = () => { api.history(doc.id).then(setList).catch(() => setList([])); api.deleted().then(setGone).catch(() => {}); };
  useEffect(load, [doc.id]);
  const restore = async v => {
    if (!confirm(`Go back to the version from ${when(v.at)}? The issue as it is now is kept in this list, so you can come back.`)) return;
    const st = useApp.getState();
    try { await st.flush(); await api.restore(doc.id, v.at); await st.open(doc.id); st.say('Back to the version from ' + when(v.at) + '.'); close(); } catch (e) { st.say(e.message); }
  };
  const bringBack = async g => {
    const st = useApp.getState();
    try { await api.restoreDeleted(g.id); await st.refreshIssues(); st.say(`“${g.name} No. ${g.issue}” is back in the issue list.`); load(); } catch (e) { st.say(e.message); }
  };
  return (
    <Dialog title="Earlier versions" onClose={close} lede="The app keeps a copy of this issue as you work, at most one every quarter of an hour, and the newest forty. Going back never loses the current version.">
      {list === null && <p className="note">Looking…</p>}
      {list && !list.length && <p className="note">No earlier versions yet. The first is kept the next time this issue is saved.</p>}
      {list && list.length > 0 && <div className="vlist">{list.map(v => (
        <div className="vrow" key={v.at}><div><b>{when(v.at)}</b><small>{v.words.toLocaleString()} words, {v.blocks} blocks{v.headline ? ' · ' + v.headline : ''}</small></div><button className="sm" onClick={() => restore(v)}>Go back to this</button></div>
      ))}</div>}
      {gone.length > 0 && <>
        <h2>Deleted issues</h2>
        <div className="vlist">{gone.map(g => (
          <div className="vrow" key={g.id}><div><b>{g.name} No. {g.issue}</b><small>{g.date}{g.deletedAt ? ' · deleted ' + when(g.deletedAt) : ''}</small></div><button className="sm" onClick={() => bringBack(g)}>Bring back</button></div>
        ))}</div>
      </>}
      <div className="foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

/* ---------- after export: how to print it, and how much ink it takes ---------- */
// The share of a page that is black, read from a picture of the page.
async function coverage(base64) {
  const img = new Image(); img.src = 'data:image/png;base64,' + base64; await img.decode();
  const w = 300, h = Math.round(img.height * w / img.width), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let dark = 0;
  for (let i = 0; i < d.length; i += 4) dark += 1 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
  return Math.round(dark / (d.length / 4) * 1000) / 10;
}
export function RecipeDialog() {
  const p = useApp(s => s.printed), doc = useApp(s => s.doc), profile = useApp(s => s.settings.profile);
  const [ink, setInk] = useState(null);
  const close = () => useApp.setState({ dialog: null, printed: null });
  useEffect(() => {
    let live = true;
    api.pageImages(doc.id).then(async r => { const out = []; for (const b of r.images) out.push(await coverage(b)); if (live) setInk(out); }).catch(() => { if (live) setInk([]); });
    return () => { live = false; };
  }, [doc.id]);
  if (!p) return null;
  const paper = paperOf(doc.design), pages = doc.design.pages || 2, sheetPaper = p.booklet ? BOOKLET[doc.design.paper || 'letter'] : paper.name.split(',')[0];
  const heavy = ink && ink.some(n => n >= 25), worst = ink && ink.length ? Math.round(Math.max(...ink)) : 0;
  const cost = ink && ink.length ? inkCost(ink, paper, profile) : null;
  return (
    <Dialog title={p.estimate ? 'Ink for a run' : 'Saved. How to print it'} onClose={close} lede={p.estimate ? 'Measured from a picture of each page as it stands now.' : `${p.name} is in your Downloads folder.${p.booklet ? ` It is a booklet: ${p.sheets} sheet${p.sheets === 1 ? '' : 's'}${p.blanks ? `, with ${p.blanks} blank page${p.blanks === 1 ? '' : 's'} at the back` : ''}.` : ''}`}>
      {!p.estimate && p.check && <p className="note" style={{ marginTop: 0 }}>{p.check.issues?.length
        ? <><b style={{ color: 'var(--red, #c61600)' }}>This file may not print cleanly:</b> it still holds {p.check.issues.join(' and ')}. Fine white lines can appear when a file like that is printed.</>
        : <>Checked before saving: nothing see-through is left in the file, so it goes to the printer as it is{p.check.images ? ` (${p.check.images} picture${p.check.images === 1 ? '' : 's'}${p.check.toGrey ? ', stored as grey' : ''})` : ''}.{p.check.onWhite ? ` ${p.check.onWhite} picture${p.check.onWhite === 1 ? ' has' : 's have'} see-through areas of their own and were set on white.` : ''}</>}</p>}
      {!p.estimate && <ol className="recipe">
        <li>Open the PDF and choose Print. Printer: <b>{profile.printer || 'your printer'}</b>.</li>
        <li>Paper size: <b>{sheetPaper}</b>{p.booklet ? ', landscape' : ''}. Load that paper first.</li>
        <li>Scale: <b>Actual size</b> (100%). Never “Fit” or “Shrink”: QR codes are sized to the dot.</li>
        {(pages > 1 || p.booklet) && <li>Two-sided: <b>on</b>, flip on the <b>{p.booklet ? 'short' : 'long'} edge</b>.</li>}
        <li>{doc.design.mode === 'color' ? <>Colour: <b>on</b>.</> : <>Colour: <b>Black/Grayscale</b>, so no colour ink is used.</>} Quality: Standard; use High if the issue has photographs.</li>
        {p.booklet && <li>Fold the stack in half and staple on the fold.</li>}
      </ol>}
      <div className="card">
        <b>Black on each page</b>
        {ink === null && <p className="note" style={{ margin: '4px 0 0' }}>Measuring…</p>}
        {ink && !ink.length && <p className="note" style={{ margin: '4px 0 0' }}>Could not be measured this time.</p>}
        {ink && ink.length > 0 && <>
          <div className="inkrow">{ink.map((n, i) => <div key={i}><span>{pageName(i, pages, true)}</span><div className="inkbar"><i style={{ width: Math.min(100, n * 2.5) + '%' }} /></div><b>{Math.round(n)}%</b></div>)}</div>
          {cost && <p className="note" style={{ margin: '6px 0 0' }}><b style={{ color: 'var(--ink)' }}>About ${cost.run < 10 ? cost.run.toFixed(2) : Math.round(cost.run)} of black ink for {cost.copies} copies</b> ({Math.round(cost.each * 100)}¢ a copy, {cost.cartridges < 0.95 ? Math.round(cost.cartridges * 100) + '% of a cartridge' : cost.cartridges.toFixed(1) + ' cartridges'}). An estimate from the picture of the page, not a measurement of your printer. Copies and cartridge price are in Settings, under Printer.</p>}
          <p className="note" style={{ margin: '6px 0 0' }}>{heavy
            ? (profile.heavyOk === 'no' ? `Up to ${worst}% black, and your test sheet showed heavy black coming through the paper. Use Ink: Toner saver (Design tab) before printing a run.`
              : profile.heavyOk === 'yes' ? `Up to ${worst}% black. Your test sheet showed this printer and paper handle it.`
                : `Up to ${worst}% black, which is heavy for plain paper printed on both sides. Print one copy and look at the back before printing a run, or print the test sheet (Settings, Printer) to find out once.`)
            : 'Light to moderate. Fine for plain paper on both sides.'}</p>
        </>}
      </div>
      <div className="foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

/* ---------- facts to check: found on this computer, ticked off by a person ---------- */
export function FactsDialog() {
  const id = useApp(s => s.deskFor), b = useApp(s => s.doc.blocks.find(x => x.id === s.deskFor));
  const close = () => useApp.setState({ dialog: null });
  if (!b) return null;
  const all = blockFacts(b), done = new Set(b.checked || []);
  const left = all.filter(f => !done.has(f.key)).length;
  return (
    <Dialog title="Facts to check" onClose={close} lede={`${TYPES[b.type].label}${blockTitle(b) ? ': ' + blockTitle(b) : ''}. ${all.length ? `${all.length - left} of ${all.length} checked.` : ''}`}>
      {!all.length && <p className="empty">Nothing to check was found in this story yet.</p>}
      {KINDS.map(([k, label]) => { const list = all.filter(f => f.kind === k); return list.length ? (
        <div className="facts-group" key={k}>
          <h3>{label}</h3>
          {list.map(f => (
            <label className={'fact' + (done.has(f.key) ? ' done' : '')} key={f.key}>
              <input type="checkbox" checked={done.has(f.key)} onChange={() => useApp.getState().toggleFact(id, f.key)} />
              <span><b>{f.text}</b><small>{f.context}</small></span>
            </label>
          ))}
        </div>
      ) : null; })}
      <p className="note">Found by pattern on this computer, without AI, so it can miss things and may list a word that is not a fact. Tick each one when someone has checked it against a source: the spelling of a name, the figure, the date, the words inside quotation marks.</p>
      <div className="foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

/* ---------- an editor's read: AI points and asks, the writer decides ---------- */
export function ReadDialog() {
  const id = useApp(s => s.deskFor), b = useApp(s => s.doc.blocks.find(x => x.id === s.deskFor)), r = useApp(s => s.read), busy = useApp(s => s.readBusy);
  const close = () => useApp.setState({ dialog: null, read: null });
  if (!b) return null;
  const want = targetOf(b), over = r ? r.words - want : 0;
  return (
    <Dialog title="Editor’s read" onClose={close} lede={`${TYPES[b.type].label}${blockTitle(b) ? ': ' + blockTitle(b) : ''}`}>
      {busy && <p className="empty">Reading the draft…</p>}
      {r && <>
        <p className="note" style={{ marginTop: 0 }}>{r.words} words; this piece is written to about {want}.{over > 15 ? ` About ${over} over.` : ' It fits.'} Nothing below changes the story unless you press Cut, and Ctrl+Z puts a sentence back.</p>
        {r.cuts.length > 0 && <div className="facts-group"><h3>Sentences that could go</h3>
          {r.cuts.map((c, i) => <div className="readrow" key={i}><span>“{c.sentence}”<small>{c.why}{c.words ? ` · ${c.words} words` : ''}</small></span><button className="sm" onClick={() => { if (!useApp.getState().cutSentence(id, c.sentence)) useApp.getState().say('That sentence has changed since the read. Run it again.'); }}>Cut</button></div>)}
        </div>}
        {r.unclear.length > 0 && <div className="facts-group"><h3>Where a reader may stumble</h3>
          {r.unclear.map((c, i) => <div className="readrow" key={i}><span>“{c.sentence}”<small>{c.why}</small></span></div>)}
        </div>}
        {r.questions.length > 0 && <div className="facts-group"><h3>Questions still open</h3>
          <ul className="readqs">{r.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
        </div>}
        {!r.cuts.length && !r.unclear.length && !r.questions.length && <p className="empty">Nothing to flag.</p>}
      </>}
      <div className="foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

/* ---------- the assignment sheet: the issue's stories as text for the writers ---------- */
export function SheetDialog() {
  const doc = useApp(s => s.doc);
  const text = assignmentSheet(doc);
  const close = () => useApp.setState({ dialog: null });
  const copy = async () => { try { await navigator.clipboard.writeText(text); useApp.getState().say('Copied. Paste it into an email or a message.'); } catch { useApp.getState().say('Could not copy. Select the text and copy it by hand.'); } };
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = `assignments-no-${doc.meta.issue || 'x'}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  return (
    <Dialog title="Assignment sheet" onClose={close} lede="Each story with its writer, length, status and brief. Set those on a story’s Block tab.">
      <textarea className="sheet" readOnly rows={16} value={text} onFocus={e => e.target.select()} />
      <div className="foot"><button onClick={save}>Save as a text file</button><button className="primary" onClick={copy}>Copy</button><button onClick={close}>Done</button></div>
    </Dialog>
  );
}
