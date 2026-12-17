import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../store.js';
import { Dialog } from './assistant.jsx';
import { TYPES, targetOf, blockTitle } from '@shared/blocks.js';
import { units, wordsLeft, rebuild, cutFromEnd, wordCount } from '@shared/trim.js';

// Fit a story to its place. AI does the first pass; the editor sees every cut struck through,
// clicks any sentence to keep or cut it, and applies. The full text is kept and can be restored.
export function TrimDialog() {
  const id = useApp(s => s.deskFor), b = useApp(s => s.doc.blocks.find(x => x.id === id)), hasKey = useApp(s => s.settings.hasKey);
  const field = b && TYPES[b.type].text, body = b ? String(b[field] || '') : '';
  const us = useMemo(() => units(body), [body]);
  const [target, setTarget] = useState(() => (b ? targetOf(b) : 0));
  const [cut, setCut] = useState(() => new Set()), [busy, setBusy] = useState(''), [note, setNote] = useState(''), [draft, setDraft] = useState(null);
  const close = () => useApp.setState({ dialog: null });
  const total = wordsLeft(us, new Set()), left = wordsLeft(us, cut), over = left - target;
  const ai = async mode => {
    if (!hasKey) { setNote('This needs the Anthropic key. The owner adds it in Settings.'); return; }
    setBusy(mode === 'cut' ? 'Choosing what to cut…' : 'Editing it down…'); setNote('');
    try {
      const r = await api.fit({ block: { ...b, [field]: body }, target, mode });
      if (mode === 'cut') { setCut(new Set(r.remove)); setNote(r.note + ` ${r.words} words down to ${r.after}.`); }
      else setDraft(r);
    } catch (e) { setNote(e.message); }
    setBusy('');
  };
  // Opened on a story that is too long: make the first pass straight away.
  useEffect(() => { if (b && hasKey && total > target * 1.05 && total >= 60) ai('cut'); }, []);
  if (!b) return null;
  const toggle = u => setCut(c => { const n = new Set(c); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n; });
  const togglePar = p => setCut(c => { const ids = us.filter(u => u.p === p).map(u => u.id), all = ids.every(i => c.has(i)), n = new Set(c); ids.forEach(i => all ? n.delete(i) : n.add(i)); return n; });
  const apply = text => { useApp.getState().applyTrim(b.id, text); close(); };
  const pars = []; for (const u of us) (pars[u.p] ||= []).push(u);
  const meter = <div className={'trim-meter' + (over > target * 0.04 ? ' over' : '')}><b>{draft ? draft.after : left}</b> words<span> of {total} written. Fits at </span>
    <input type="number" min="30" max="5000" step="10" value={target} onChange={e => setTarget(Math.max(0, Number(e.target.value) || 0))} aria-label="Words that fit" />
    <span>{!draft && (over > 0 ? `${over} still to cut` : `${-over} to spare`)}</span></div>;
  if (draft) return (
    <Dialog title={'Edited to fit: ' + (blockTitle(b) || TYPES[b.type].label)} onClose={close} lede="AI edited the wording down to length. Read it before you use it; you can change anything here.">
      {meter}
      {draft.warnings.length > 0 && <ul className="trim-warn">{draft.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      {draft.note && <p className="note">{draft.note}</p>}
      <textarea className="trim-edit" rows={18} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value, after: wordCount(e.target.value.replace(/^(##|>|!!)\s?.*$/gm, m => m.startsWith('!!') ? '' : m.replace(/^(##|>)\s?/, ''))) })} />
      <div className="actions"><button onClick={() => setDraft(null)}>Back to my text</button><button className="primary" onClick={() => apply(draft.body)}>Use this version</button></div>
    </Dialog>
  );
  return (
    <Dialog title={'Fit to the page: ' + (blockTitle(b) || TYPES[b.type].label)} onClose={close} lede="Struck-through sentences will be cut. Click any sentence to cut it or keep it; click the bar beside a paragraph for the whole paragraph.">
      {meter}
      <div className="row trim-acts">
        <button className="primary" disabled={!!busy || total <= target} onClick={() => ai('cut')} title="AI chooses whole sentences to remove so the story fits. Every word that stays is as written.">Cut to fit (AI)</button>
        <button disabled={!!busy || total <= target} onClick={() => ai('tighten')} title="AI edits the wording down to length: cuts, and trims wordy phrases. Quotations stay word for word. You see the result before anything changes.">Edit down to fit (AI)</button>
        <button disabled={!!busy || left <= target} onClick={() => setCut(c => cutFromEnd(us, target, c))} title="Cuts whole paragraphs from the bottom until it fits.">Cut from the end</button>
        <button disabled={!!busy || !cut.size} onClick={() => { setCut(new Set()); setNote(''); }}>Keep everything</button>
      </div>
      {(busy || note) && <p className="note" role="status">{busy || note}</p>}
      <div className="trim-text" aria-busy={!!busy}>{pars.map((list, p) => (
        <div className="trim-par" key={p}>
          <button className={'trim-bar' + (list.every(u => cut.has(u.id)) ? ' on' : '')} onClick={() => togglePar(p)} aria-label={'Cut or keep paragraph ' + (p + 1)} />
          <p className={list[0].kind !== 'text' && list[0].kind !== 'q' ? 'mark' : ''}>{list.map(u => <span key={u.id} role="button" tabIndex={0} className={cut.has(u.id) ? 'cut' : ''} onClick={() => toggle(u)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(u); } }}>{u.text} </span>)}</p>
        </div>))}</div>
      <div className="actions">
        {b.uncut && <button onClick={() => { useApp.getState().restoreUncut(b.id); setCut(new Set()); setNote('The full text is back.'); }} title="Puts back the story as it was before it was first cut.">Restore the full text ({wordCount(b.uncut)} words)</button>}
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={!cut.size} onClick={() => apply(rebuild(us, cut))}>Cut {total - left} words</button>
      </div>
    </Dialog>
  );
}
