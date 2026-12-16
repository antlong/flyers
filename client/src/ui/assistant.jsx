import { UsersCard } from './auth.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TYPES, blockTitle } from '@shared/blocks.js';
import { parseArticle, photos } from '@shared/article.js';
import { pickImage } from './panels.jsx';
import { useApp, BLANK_INTERVIEW } from '../store.js';
import { api } from '../api.js';
import { SmartInput, QrNote } from './editors.jsx';

const SUGGEST = [
  'Proofread the whole issue. Fix clear typos with edits and list anything that needs my decision.',
  'Which block is the weakest use of space, and what should replace it?',
  'Read the feature as a stranger would. Where does it drag, and what should be cut?',
  'Reorder side two so the columns pack tighter.',
  'Make the tone drier and cut any hype.'
];

export function Assistant() {
  const chat = useApp(s => s.chat), busy = useApp(s => s.busy), browser = useApp(s => s.browser);
  const sel = useApp(s => s.doc.blocks.find(b => b.id === s.selectedId));
  const stats = useApp(s => s.stats);
  const { send, fitPages, fillGaps, artPass, undo, select } = useApp.getState();
  const aiWrites = useApp(s => !!s.settings.profile.aiWrites);
  const [text, setText] = useState('');
  const log = useRef(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [chat.length, busy]);
  const go = () => { const t = text.trim(); if (!t || busy) return; setText(''); send(t); };
  const roomy = stats.some(p => !p.over && p.free > 0.12);
  return (
    <div className="pane flush">
      <div className="acts">
        <button className="primary" disabled={!!busy} onClick={() => useApp.setState({ dialog: 'paste' })}>Paste your article</button>
        <button disabled={!!busy} style={{ gridColumn: '1 / -1' }} onClick={() => useApp.setState({ dialog: 'interview' })}>Interview for the feature</button>
        {aiWrites && <button disabled={!!busy} style={{ gridColumn: '1 / -1' }} onClick={() => useApp.setState({ dialog: 'build' })}>Build the rest of the issue</button>}
        <button disabled={!!busy} onClick={fitPages}>Fit pages</button>
        {aiWrites && <button disabled={!!busy || !roomy} onClick={fillGaps} title={roomy ? '' : 'No page has much empty space'}>Fill empty space</button>}
        {aiWrites && <button disabled={!!busy || !browser} onClick={artPass} title={browser ? 'Renders the pages and has the editor look at them' : 'Needs Chrome or Edge installed'} style={{ gridColumn: '1 / -1' }}>Art director pass</button>}
      </div>
      <div className="log" ref={log}>
        {chat.length === 0 && <>
          <p className="note" style={{ margin: 0 }}>Tell the editor what you want. It sees the whole issue and the measured layout, edits blocks directly, and can search the web. Every change is one Undo.</p>
          <div className="sugg">{SUGGEST.map(s => <button key={s} disabled={!!busy} onClick={() => send(s)}>{s}</button>)}</div>
        </>}
        {chat.map(m => (
          <div key={m.id} className={'msg ' + m.role}>
            {m.text}
            {m.needs?.length > 0 && <><span className="meta" style={{ color: 'inherit', fontWeight: 700 }}>Needs from you:</span><ul>{m.needs.map((n, i) => <li key={i}>{n}</li>)}</ul></>}
            {m.role === 'assistant' && (m.applied > 0 || m.note) && <span className="meta">
              {m.applied > 0 && <>{m.applied} change{m.applied > 1 ? 's' : ''} applied. <button className="link" onClick={undo}>Undo</button> </>}{m.note}
            </span>}
          </div>
        ))}
      </div>
      <div className="compose">
        {sel && sel.type !== 'break' && <div className="about">About: <b>{TYPES[sel.type].label}{blockTitle(sel) ? ' “' + blockTitle(sel).slice(0, 34) + '”' : ''}</b><button className="link" onClick={() => select(null)}>whole issue instead</button></div>}
        <textarea rows={3} value={text} placeholder="Make the signing the lead. Cut the second review. Add a brief about…" onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } }} />
        <div className="row"><span className="note" style={{ margin: 0 }}>Enter to send, Shift+Enter for a new line</span><button className="primary sm" disabled={!!busy || !text.trim()} onClick={go}>Send</button></div>
      </div>
    </div>
  );
}

export function Dialog({ title, lede, children, onClose }) {
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="veil" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{lede && <p className="lede">{lede}</p>}{children}</div>
    </div>
  );
}

/* ---------- paste an article: no AI involved ---------- */
export function PasteDialog() {
  const [text, setText] = useState('');
  const [headline, setHeadline] = useState('');
  const [deck, setDeck] = useState('');
  const [byline, setByline] = useState('');
  const [pulls, setPulls] = useState(true);
  const [pictures, setPictures] = useState({});
  const [asText, setAsText] = useState({});
  const [skip, setSkip] = useState({});
  const [url, setUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const close = () => useApp.setState({ dialog: null });
  const parsed = useMemo(() => parseArticle(text, { pulls, pictures, asText, skip }), [text, pulls, pictures, asText, skip]);
  const slots = useMemo(() => photos(parseArticle(text, { pulls: false }).body), [text]);
  const withPic = photos(parsed.body).filter(p => p.url).length;
  const fetchLink = async () => {
    if (!url.trim() || fetching) return;
    setFetching(true);
    try {
      const r = await api.extract(url.trim());
      setText(r.text); if (r.headline) setHeadline(r.headline); if (r.byline) setByline(r.byline);
      useApp.getState().say(`Fetched ${r.words} words` + (r.pictures ? ` and ${r.pictures} picture${r.pictures > 1 ? 's' : ''}.` : '.') + ' Check it over, then press Place it.');
    } catch (e) { useApp.getState().say(e.message); } finally { setFetching(false); }
  };
  return (
    <Dialog title="Paste the article" onClose={close}
      lede="Paste the whole piece exactly as it is. The app sets it on side one, carries it over to side two if it is long, and rearranges the other blocks around it. Nothing is rewritten.">
      <textarea rows={12} autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Paste the article text here." />
      <div className="row tight" style={{ margin: '6px 0 12px' }}>
        <input type="text" value={url} placeholder="Or paste a link to the article on your site" onChange={e => setUrl(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') fetchLink(); }} />
        <button className="sm" disabled={!url.trim() || fetching} onClick={fetchLink}>{fetching ? 'Fetching…' : 'Fetch it'}</button>
      </div>
      <label>Headline<input type="text" value={headline} placeholder={parsed.headline || 'Type the headline'} onChange={e => setHeadline(e.target.value)} /></label>
      <div className="two">
        <label>Line under the headline (optional)<input type="text" value={deck} onChange={e => setDeck(e.target.value)} /></label>
        <label>Byline (optional)<input type="text" value={byline} placeholder={parsed.byline || 'By …'} onChange={e => setByline(e.target.value)} /></label>
      </div>
      {slots.length > 0 && <div className="card" style={{ marginBottom: 10 }}>
        <div className="note" style={{ margin: '0 0 8px' }}><b style={{ color: 'var(--ink)' }}>{slots.length} photo caption{slots.length > 1 ? 's' : ''} found.</b> Add the picture for each one. You can also add them later.</div>
        {slots.map(({ caption: c, url: got }) => (
          <div key={c} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            {(pictures[c] || got) && !skip[c] && <img src={pictures[c] || got} alt="" style={{ width: 44, height: 44, objectFit: 'cover', flex: 'none' }} />}
            <span style={{ flex: 1, fontSize: 12.5, opacity: asText[c] || skip[c] ? 0.5 : 1, textDecoration: skip[c] ? 'line-through' : 'none' }}>{c || 'Picture with no caption'}</span>
            {!asText[c] && !skip[c] && <button className="sm" onClick={async () => { const u = await pickImage(); if (u) setPictures(p => ({ ...p, [c]: u })); }}>{pictures[c] || got ? 'Replace' : 'Add picture'}</button>}
            {!asText[c] && <button className="sm ghost" title="Leave this picture and its caption out of the flyer" onClick={() => setSkip(a => ({ ...a, [c]: !a[c] }))}>{skip[c] ? 'Put back' : 'Leave out'}</button>}
            {!got && !skip[c] && <button className="sm ghost" title="This line is part of the article, not a caption" onClick={() => setAsText(a => ({ ...a, [c]: !a[c] }))}>{asText[c] ? 'It is a caption' : 'Not a caption'}</button>}
          </div>
        ))}
      </div>}
      <label className="chk"><input type="checkbox" checked={pulls} onChange={e => setPulls(e.target.checked)} />Set a pull quote, using a line that is already in the article</label>
      <div className="foot" style={{ alignItems: 'center' }}>
        <span className="note" style={{ margin: '0 auto 0 0' }}>{parsed.words ? `${parsed.words} words` + (withPic ? `, ${withPic} picture${withPic > 1 ? 's' : ''}` : '') + (parsed.words > 1500 ? '. Long for one sheet: expect small type.' : '') : ''}</span>
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={parsed.words < 20} onClick={() => useApp.getState().placeArticle({ headline, deck, byline, text, pulls, pictures, asText, skip })}>Place it</button>
      </div>
    </Dialog>
  );
}

// Asks for a link to turn into a block. (The desktop window has no built-in prompt box.)
export function LinkDialog() {
  const [url, setUrl] = useState('');
  const close = () => useApp.setState({ dialog: null });
  const go = () => { const u = url.trim(); if (!u) return; close(); useApp.getState().importLink(u); };
  return (
    <Dialog title="Add from a link" onClose={close} lede="Paste a link to an event page, a book page or an article. The AI editor reads it and adds the right kind of block, using only what the page says. For a whole article with no AI, use Paste article instead.">
      <input type="text" autoFocus value={url} placeholder="https://…" onChange={e => setUrl(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
      <div className="foot"><button onClick={close}>Cancel</button><button className="primary" disabled={!url.trim()} onClick={go}>Add it</button></div>
    </Dialog>
  );
}

export function BuildDialog() {
  const browser = useApp(s => s.browser), hasKey = useApp(s => s.settings.hasKey);
  const unused = useApp(s => s.log.filter(e => !e.usedIn).length);
  const hasFeature = useApp(s => s.doc.blocks.some(b => b.type === 'feature' && b.body && !/Side one is one story|Paste your article here/.test(b.headline)));
  const [brief, setBrief] = useState('');
  const [useLog, setUseLog] = useState(true);
  const [research, setResearch] = useState(false);
  const [pagesWanted, setPages] = useState(2);
  const [visual, setVisual] = useState(true);
  const close = () => useApp.setState({ dialog: null });
  const ready = brief.trim() || (useLog && unused > 0);
  return (
    <Dialog title="Build the rest of the issue" onClose={close}
      lede={(hasFeature ? 'The feature stays exactly as it is. ' : 'There is no feature yet, so side one will get the strongest item as a short lead. Run the interview first for a real one. ') + 'Everything else is rebuilt from the store log and whatever you add here: the calendar, overheard lines, reviews, the sales chart, shop notes. One Undo brings the old blocks back.'}>
      <label className="chk"><input type="checkbox" checked={useLog && unused > 0} disabled={!unused} onChange={e => setUseLog(e.target.checked)} />Use the {unused} unused note{unused === 1 ? '' : 's'} in the store log</label>
      <label style={{ marginTop: 10 }}>Anything else for this issue<textarea rows={8} autoFocus value={brief} onChange={e => setBrief(e.target.value)}
        placeholder={'Signing Sat Dec 12, 5–7pm, [author] for [book], free, at the shop\nSold most this month: …, then …, then …\nLoved the new [title]: reads like … 5 daggers. Review by Anthony\nClosed Dec 25, open till 9 the week before'} /></label>
      <label className="chk"><input type="checkbox" checked={research} onChange={e => setResearch(e.target.checked)} />Add a small “From the wire” column of current horror book news from the web</label>
      <label className="chk"><input type="checkbox" checked={visual && browser} disabled={!browser} onChange={e => setVisual(e.target.checked)} />Render the pages and check the printed look{browser ? '' : ' (needs Chrome or Edge)'}</label>
      <label style={{ marginTop: 10 }}>Length<select value={pagesWanted} onChange={e => setPages(Number(e.target.value))} style={{ maxWidth: 260 }}>
        <option value={2}>Two sides (one sheet)</option><option value={1}>One side</option></select></label>
      <div className="foot">
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={() => { close(); if (!hasKey) { useApp.setState({ dialog: 'settings' }); return; } useApp.getState().build({ brief, research, pagesWanted, visual: visual && browser, useLog: useLog && unused > 0 }); }}>Build it</button>
      </div>
    </Dialog>
  );
}

/* ---------- the interview ---------- */
const wordsOf = iv => (iv.transcript.map(t => t.a).join(' ') + ' ' + iv.raw).trim().split(/\s+/).filter(Boolean).length;
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

function useDictation(onText) {
  const rec = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => rec.current?.stop(), []);
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new SR(); r.continuous = true; r.interimResults = false; r.lang = 'en-US';
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim()); };
    r.onend = () => setOn(false);
    r.onerror = e => { setOn(false); if (e.error !== 'aborted' && e.error !== 'no-speech') useApp.getState().say('Dictation stopped: ' + e.error + '.'); };
    rec.current = r; r.start(); setOn(true);
  };
  return { on, toggle, available: !!SR };
}

export function InterviewDialog() {
  const iv = useApp(s => s.interview), asking = useApp(s => s.asking), hasKey = useApp(s => s.settings.hasKey);
  const flyer = useApp(s => s.doc.meta.name);
  const { setInterview, ask, answer, questionList, writeFeature } = useApp.getState();
  const [text, setText] = useState('');
  const [style, setStyle] = useState('story');
  const started = iv.transcript.length > 0 || !!iv.pending || iv.questions.length > 0 || iv.done;
  const dict = useDictation(t => setText(cur => (cur ? cur.trimEnd() + ' ' : '') + t));
  const close = () => useApp.setState({ dialog: null });
  const scroller = useRef(null);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [iv.transcript.length, iv.pending]);
  const n = wordsOf(iv);
  const begin = () => { if (!hasKey) { useApp.setState({ dialog: 'settings' }); return; } iv.mode === 'live' ? ask() : questionList(); };
  const submit = () => { if (!text.trim() || asking) return; if (dict.on) dict.toggle(); const t = text; setText(''); answer(t); };
  const meter = (
    <div style={{ margin: '12px 0 4px' }}>
      <div className="note" style={{ margin: 0 }}><b style={{ color: 'var(--ink)' }}>{n} words of material.</b> {n < 150 ? 'Keep going: a feature needs something to quote.' : n < 450 ? 'Enough for a short piece. A full side takes about 500 or more.' : 'Enough for a full side.'}</div>
      <div className="wbar" style={{ marginBottom: 0 }}><b style={{ width: Math.min(100, n / 6) + '%' }} /></div>
    </div>
  );
  const finish = (
    <div className="foot" style={{ alignItems: 'center' }}>
      <button className="link" style={{ marginRight: 'auto', fontSize: 12 }} onClick={() => { if (confirm('Throw away this interview and start a new one?')) { setInterview({ ...BLANK_INTERVIEW }); setText(''); } }}>Start over</button>
      <select value={style} onChange={e => setStyle(e.target.value)} style={{ width: 'auto', margin: 0 }} aria-label="Format">
        <option value="story">Reported story with quotes</option><option value="qa">Edited Q&A</option><option value="told">In their own words</option>
      </select>
      <button onClick={close}>Save and close</button>
      <button className="primary" disabled={n < 60 || asking} onClick={() => writeFeature(style)}>Write the feature</button>
    </div>
  );

  if (!started) return (
    <Dialog title="Interview for the feature" onClose={close}
      lede={`Side one of ${flyer} is one long piece. It comes from an interview, so the words are real. Say what the story is; the editor does the asking.`}>
      <label>What’s the story?<small>A sentence is enough. The more specific, the better the questions.</small>
        <textarea rows={3} autoFocus value={iv.topic} onChange={e => setInterview({ topic: e.target.value })} placeholder="The night forty people came to a signing in a room built for twelve" /></label>
      <div className="two">
        <label>Who is answering?<input type="text" value={iv.who} onChange={e => setInterview({ who: e.target.value })} placeholder="Name as it should print" /></label>
        <label>They are<select value={iv.role} onChange={e => setInterview({ role: e.target.value })}>
          <option value="owner">The owner</option><option value="staff">A bookseller</option><option value="guest">An author or guest</option><option value="customer">A customer</option></select></label>
      </div>
      <label>How<select value={iv.mode} onChange={e => setInterview({ mode: e.target.value })}>
        <option value="live">Interview now, one question at a time, with follow-ups</option>
        <option value="batch">Give me the questions to email, and I’ll paste the reply</option></select></label>
      <div className="foot"><button onClick={close}>Cancel</button><button className="primary" disabled={!iv.topic.trim() || !iv.who.trim() || asking} onClick={begin}>{asking ? 'Thinking…' : 'Start'}</button></div>
    </Dialog>
  );

  if (iv.mode === 'batch') return (
    <Dialog title={'Questions for ' + iv.who} onClose={close} lede={iv.intro || 'Send these, then paste the reply below exactly as it arrives.'}>
      <div className="card"><ol style={{ margin: 0, paddingLeft: 20 }}>{iv.questions.map((q, i) => <li key={i} style={{ marginBottom: 6 }}>{q}</li>)}</ol>
        <div className="row" style={{ marginTop: 8 }}><button className="sm" onClick={() => { navigator.clipboard?.writeText((iv.intro ? iv.intro + '\n\n' : '') + iv.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')); useApp.getState().say('Questions copied.'); }}>Copy the questions</button></div></div>
      <label style={{ marginTop: 12 }}>Their reply<small>Paste it unedited. Quotations are checked against this text.</small>
        <textarea rows={10} value={iv.raw} onChange={e => setInterview({ raw: e.target.value })} /></label>
      {meter}{finish}
    </Dialog>
  );

  return (
    <Dialog title={'Interview: ' + iv.who} onClose={close} lede={iv.angle ? 'Where this is heading: ' + iv.angle : iv.topic}>
      <div className="ivlog" ref={scroller}>
        {iv.transcript.map((t, i) => <div key={i} className="ivqa"><b>{t.q}</b><p>{t.a || <em>Skipped</em>}</p></div>)}
        {iv.pending && <div className="ivq">{iv.pending}</div>}
        {asking && <div className="note">Thinking of the next question…</div>}
        {iv.done && !iv.pending && <div className="ivq" style={{ fontSize: 15 }}>That’s enough to write from. Pick a format and press Write the feature, or keep going.</div>}
      </div>
      {iv.pending && <>
        <textarea rows={5} autoFocus value={text} placeholder="Answer the way you’d say it out loud. Details beat polish." onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }} />
        <div className="row" style={{ marginTop: 6 }}>
          <button className="primary sm" disabled={!text.trim() || asking} onClick={submit}>Answer (Ctrl+Enter)</button>
          {dict.available && !useApp.getState().desktop && <button className={'sm' + (dict.on ? ' on' : '')} onClick={dict.toggle}>{dict.on ? 'Stop dictating' : 'Dictate'}</button>}
          <button className="sm ghost" disabled={asking} onClick={() => { setText(''); answer(''); }}>Skip this one</button>
        </div>
      </>}
      {!iv.pending && !asking && <div className="row"><button className="sm" onClick={() => { setInterview({ done: false }); ask(); }}>Ask me another</button></div>}
      {meter}{finish}
    </Dialog>
  );
}

// One saved key: paste, save, test, remove. The key itself never comes back
// from the app once saved, only whether one exists.
function KeyRow({ name, which, has, fromEnv, envName, placeholder, help, field, clearField }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const apply = async (patch, label) => {
    setBusy(label); setResult(null);
    try { const s = await api.saveSettings(patch); useApp.setState({ settings: s }); setValue(''); return true; }
    catch (e) { setResult({ ok: false, message: e.message }); return false; } finally { setBusy(''); }
  };
  const test = async () => {
    if (value.trim() && !(await apply({ [field]: value }, 'Saving…'))) return;
    setBusy('Testing…'); setResult(null);
    try { setResult(await api.testKey(which)); } catch (e) { setResult({ ok: false, message: e.message }); } finally { setBusy(''); }
  };
  return (
    <div className="keyrow">
      <label>{name}
        <small>{fromEnv ? `Set by the ${envName} environment variable on the server, which takes priority.` : has ? 'A key is saved. Paste a new one to replace it.' : help}</small>
        <span className="row tight">
          <input type="password" autoComplete="off" spellCheck={false} value={value} placeholder={has ? '••••••••••••  saved' : placeholder} onChange={e => setValue(e.target.value)} />
          <button className="sm" disabled={!!busy || !value.trim()} onClick={e => { e.preventDefault(); apply({ [field]: value }, 'Saving…').then(ok => ok && setResult({ ok: true, message: 'Saved.' })); }}>Save key</button>
          <button className="sm" disabled={!!busy || (!has && !value.trim())} onClick={e => { e.preventDefault(); test(); }}>{busy || 'Test'}</button>
          {has && !fromEnv && <button className="sm ghost" disabled={!!busy} onClick={e => { e.preventDefault(); if (confirm(`Remove the saved ${name}?`)) apply({ [clearField]: true }, 'Removing…').then(ok => ok && setResult({ ok: true, message: 'Removed.' })); }}>Remove</button>}
        </span>
      </label>
      {result && <p className={'keymsg' + (result.ok ? '' : ' bad')} role="status">{result.message}</p>}
    </div>
  );
}

export function SettingsDialog() {
  const settings = useApp(s => s.settings);
  const [model, setModel] = useState(settings.model);
  const p = settings.profile, update = useApp(s => s.update), browser = useApp(s => s.browser);
  const sheet = async paper => {
    try {
      const r = await fetch('/api/testsheet.pdf?paper=' + paper);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The test sheet could not be made.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `printer-test-sheet-${paper}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      useApp.getState().say('Test sheet saved to your downloads folder. Print it double-sided at actual size, flipping on the long edge.');
    } catch (e) { useApp.getState().say(e.message); }
  };
  const { setProfile } = useApp.getState();
  const close = () => { useApp.getState().flushProfile(); useApp.setState({ dialog: null }); };
  const f = (k, label, rows, plain) => <label>{label}{rows
    ? <textarea rows={rows} value={p[k] || ''} onChange={e => setProfile({ [k]: e.target.value })} />
    : <SmartInput plain={plain} value={p[k] || ''} onChange={v => setProfile({ [k]: v })} />}</label>;
  const saveModel = v => { setModel(v); if (v.trim()) api.saveSettings({ model: v.trim() }).then(s => useApp.setState({ settings: { ...useApp.getState().settings, model: s.model } })).catch(() => {}); };
  return (
    <Dialog title="Settings" onClose={close}>
      <h2>People</h2>
      <UsersCard />
      <h2>Keys</h2>
      <div className="card">
        <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>Keys are kept encrypted on the server and are never sent back to a browser. They are sent only to the service they belong to, and are never shown again or sent to this window once saved. Pasting an article, laying out pages and exporting need no key at all.</p>
        <KeyRow name="Google API key" which="google" has={settings.hasGoogleKey} fromEnv={settings.googleFromEnv} envName="GOOGLE_API_KEY" field="googleKey" clearField="clearGoogleKey" placeholder="AIza…"
          help="Optional. Lets the ISBN lookup search Google Books when Open Library has no record. The key must have the Books API enabled in Google Cloud." />
        <KeyRow name="Anthropic API key" which="anthropic" has={settings.hasKey} fromEnv={settings.keyFromEnv} envName="ANTHROPIC_API_KEY" field="apiKey" clearField="clearKey" placeholder="sk-ant-…"
          help="Optional. Only the Assistant, the interview, Build and the News tab use it. Usage is billed to this key." />
        <label style={{ marginBottom: 0 }}>AI model<small>Used with the Anthropic key. Sonnet is the default; Opus plans and writes better and costs more; Haiku is fastest.</small>
          <input type="text" list="models" value={model} onChange={e => saveModel(e.target.value)} />
          <datalist id="models"><option value="claude-sonnet-5-5" /><option value="claude-opus-5-5" /><option value="claude-haiku-5-5" /></datalist></label>
      </div>
      <h2>Store profile</h2>
      <div className="card">
        <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>Saved as you type, and carried straight into this issue and your other issues: the masthead name, the footer line, the Horror Club box and the review link. Anything you reworded by hand in an issue is left alone. Undo works.</p>
        <div className="two">{f('store', 'Store name')}{f('flyerName', 'Flyer name')}</div>
        {f('about', 'What the store is')}
        {f('address', 'Address')}
        <div className="two">{f('hours', 'Hours')}{f('url', 'Website', 0, true)}</div>
        {f('eventsUrl', 'Events page (the calendar is filled from here)', 0, true)}
        {f('club', 'Horror Club perks', 2)}
        {f('reviewUrl', 'Google review link (printed as a QR code)', 0, true)}
        <QrNote url={p.reviewUrl} max={1.2} />
        {f('authors', 'Authors to track (their new books appear on the News tab; no AI needed)', 2)}
        {f('musicTags', 'Music styles to follow (for the New music block; no AI needed)', 2)}
        {f('submitUrl', 'Reader submissions link (your form; printed as a QR code on reader blocks)', 0, true)}
        {f('voice', 'House voice (AI tools only)', 3)}
      </div>
      <h2>Printer</h2>
      <div className="card">
        {f('printer', 'Printer')}
        <p className="note" style={{ margin: '0 0 8px' }}>Print the test sheet once, double-sided at actual size on your usual paper. It shows what this printer does with solid black, fine lines, small type and QR codes near the edges, and whether the two sides line up.</p>
        <div className="row">{[['letter', 'Letter'], ['legal', 'Legal'], ['tabloid', 'Tabloid']].map(([k, l]) => <button key={k} className="sm" disabled={!browser} onClick={() => sheet(k)}>Test sheet, {l}</button>)}</div>
        {!browser && <p className="note">Needs Chrome or Edge on this computer.</p>}
        <div className="two" style={{ marginTop: 10 }}>
          <label>Smallest QR size that scanned in all three rows<select value={p.qrDots || 7} onChange={e => { setProfile({ qrDots: Number(e.target.value) }); useApp.getState().setDesign({ qrDots: Number(e.target.value) }); }}>
            <option value={5}>5 (codes can be smallest)</option><option value={6}>6</option><option value={7}>7 (safe default)</option><option value={8}>8 (codes print larger)</option></select></label>
          <label>The solid black block, seen from the back<select value={p.heavyOk || 'untested'} onChange={e => setProfile({ heavyOk: e.target.value })}>
            <option value="untested">Not tested yet</option><option value="yes">Fine: no show-through, paper flat</option><option value="no">Shows through or ripples</option></select></label>
        </div>
        <label>The top and bottom rows of codes<select value={p.edgeQr || 'untested'} onChange={e => { setProfile({ edgeQr: e.target.value }); useApp.getState().setDesign({ edgeQr: e.target.value }); }}>
          <option value="untested">Not tested yet: codes at the foot of a page print one size up</option><option value="ok">Scanned as easily as the middle row</option><option value="weak">Needed a larger size than the middle row</option></select></label>
        <div className="two">
          <label>Copies in a run<input type="number" min="1" max="5000" value={p.copies ?? 150} onChange={e => setProfile({ copies: Number(e.target.value) || 0 })} /></label>
          <label>Black cartridge: price, $<input type="number" min="0" step="0.01" value={p.inkPrice ?? 47.99} onChange={e => setProfile({ inkPrice: Number(e.target.value) || 0 })} /></label>
        </div>
        <label>Black cartridge: rated pages (812XL is 1,100, 812XXL is 2,200)<input type="number" min="0" step="50" value={p.inkYield ?? 1100} onChange={e => setProfile({ inkYield: Number(e.target.value) || 0 })} /></label>
        <p className="note" style={{ margin: 0 }}>{p.heavyOk === 'no' ? 'Use Ink: Toner saver on the Design tab; the app will warn before a heavy page is printed.' : 'These answers set how small QR codes may print and when the app warns about heavy black.'}</p>
      </div>
      <h2>What AI may do</h2>
      <div className="card">
        <label className="chk"><input type="checkbox" checked={!!p.aiWrites} onChange={e => setProfile({ aiWrites: e.target.checked })} />Let AI draft and rewrite copy</label>
        <p className="note" style={{ margin: 0 }}>Off, as it ships: people write every word that prints. AI can still search for news, turn a link into notes, ask interview questions and give an editor’s read, which points at sentences and asks questions without writing any. On: the Build, Notes to copy, Tighten and Better headline buttons come back, and a page that runs over may be cut by AI.</p>
      </div>
      <h2>Proofreading</h2>
      <div className="card">
        {f('dictionary', 'Words to accept (names, titles, shop words), separated by commas', 2)}
        <p className="note" style={{ margin: 0 }}>The authors you track and the store’s name are accepted already. Right-click an underlined word to add it here.</p>
      </div>
      <h2>Updates</h2>
      <div className="card">
        {f('updateUrl', 'Update address (a GitHub repository like owner/name, or a link to a latest.json file)', 0, true)}
        <p className="note" style={{ margin: 0 }}>{!update ? 'Checking…' : update.newer ? <><b style={{ color: 'var(--ink)' }}>Version {update.latest} is available</b> (you have {update.current}). {update.notes} {update.url && <a href={update.url} target="_blank" rel="noopener noreferrer">Get it</a>}</> : update.checked ? `You have the newest version (${update.current}).` : `Version ${update.current}. ${update.reason || ''}`}</p>
      </div>
      <div className="foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}
