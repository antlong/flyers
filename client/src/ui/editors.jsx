// Text editing tools shared by every field: smart punctuation as you type,
// formatting buttons and shortcuts, a tidy-up pass, and table-style editing
// for fields that are really rows of cells.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { smarten, tidy, toggleWrap, togglePrefix, toRows, fromRows } from '@shared/typo.js';
import { qrSpec } from '../paper/Paper.jsx';

// Keeps the caret where the typist expects after the text is auto-formatted.
function useSmart(value, onChange, plain) {
  const ref = useRef(null), caret = useRef(null);
  useLayoutEffect(() => { if (caret.current && ref.current && document.activeElement === ref.current) { ref.current.setSelectionRange(caret.current[0], caret.current[1]); } caret.current = null; });
  const put = (next, start, end = start) => { caret.current = [start, end]; onChange(next); };
  const onInput = e => {
    const raw = e.target.value, pos = e.target.selectionStart ?? raw.length;
    if (plain) return onChange(raw);
    const next = smarten(raw);
    if (next === raw) return onChange(raw);
    put(next, smarten(raw.slice(0, pos)).length);
  };
  return { ref, put, onInput };
}

export function SmartInput({ value, onChange, plain = false, ...rest }) {
  const { ref, onInput } = useSmart(value, onChange, plain);
  return <input type="text" ref={ref} value={value ?? ''} onChange={onInput} spellCheck={!plain} {...rest} />;
}

export function RichArea({ value, onChange, rows = 8, tools = ['b', 'i', 'tidy'], paragraphs = true, placeholder, onPicture }) {
  const { ref, put, onInput } = useSmart(value, onChange, false);
  const v = value ?? '';
  const sel = () => [ref.current.selectionStart, ref.current.selectionEnd];
  const wrap = mark => { const [a, b] = sel(); const r = toggleWrap(v, a, b, mark); ref.current.focus(); put(r.value, r.start, r.end); };
  const prefix = p => { const [a] = sel(); const r = togglePrefix(v, a, p); ref.current.focus(); put(r.value, r.start, r.end); };
  const onKeyDown = e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); wrap('**'); }
    if (k === 'i') { e.preventDefault(); wrap('*'); }
  };
  // Pasted text is cleaned on the way in: odd spaces removed, quotes curled, and
  // one-line-per-paragraph text given the blank lines this app uses.
  const onPaste = e => {
    const img = onPicture && [...(e.clipboardData?.files || [])].find(f => /^image\//.test(f.type));
    if (img) { e.preventDefault(); onPicture(img, sel()[0]); return; }
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    let t = text.replace(/\r\n?/g, '\n');
    if (paragraphs && /\n/.test(t) && !/\n\s*\n/.test(t)) t = t.split('\n').map(l => l.trim()).filter(Boolean).join('\n\n');
    t = tidy(t, { paragraphs });
    const [a, b] = sel();
    put(v.slice(0, a) + t + v.slice(b), a + t.length);
  };
  const B = (label, title, fn, style) => <button type="button" className="tb" title={title} style={style} onMouseDown={e => e.preventDefault()} onClick={fn}>{label}</button>;
  return (
    <div className="rich">
      <div className="toolbar">
        {tools.includes('b') && B('B', 'Bold (Ctrl+B)', () => wrap('**'), { fontWeight: 800 })}
        {tools.includes('i') && B('I', 'Italic, for book titles (Ctrl+I)', () => wrap('*'), { fontStyle: 'italic', fontFamily: 'Georgia,serif' })}
        {tools.includes('sub') && B('Subhead', 'Make this paragraph a subhead', () => prefix('## '))}
        {tools.includes('pull') && B('Pull quote', 'Make this paragraph a pull quote', () => prefix('> '))}
        {onPicture && B('Picture', 'Put a picture after this paragraph. You can also paste or drop a picture into the text.', () => onPicture(null, sel()[0]))}
        {tools.includes('tidy') && B('Tidy', 'Fix spacing, quotes, dashes and blank lines in this field', () => { const t = tidy(v, { paragraphs }); if (t !== v) put(t, Math.min(t.length, sel()[0])); })}
      </div>
      <textarea ref={ref} rows={rows} value={v} placeholder={placeholder} onChange={onInput} onKeyDown={onKeyDown} onPaste={onPaste}
        onDragOver={onPicture ? e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); } : undefined}
        onDrop={onPicture ? e => { const f = [...(e.dataTransfer.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); onPicture(f, sel()[0]); } } : undefined} />
    </div>
  );
}

const COLS = { facts: ['Label', 'The fact'], numbers: ['The figure', 'What it counts'], timeline: ['When', 'What happened'], list: ['Title', 'Author', 'Note'], events: ['Date', 'Event', 'Time and details'], overheard: ['What was said', 'Who, roughly'],
  films: ['Title', 'Year', 'Where it is free', 'Why watch it'], music: ['Artist', 'Album', 'Out', 'A few words'],
  voices: ['What they wrote', 'Name'], poll: ['Answer', 'Votes (leave empty until counted)'], ads: ['Category', 'The notice', 'How to reply'] };
export const hasRows = type => !!COLS[type];

// One row per book, event or quote, with a box for each part. The rows being
// typed are kept here untrimmed, so spaces and half-finished rows survive.
export function RowsEditor({ type, value, onChange }) {
  const cols = COLS[type];
  const [asText, setAsText] = useState(false);
  const [draft, setDraft] = useState(() => toRows(value, cols.length));
  useEffect(() => { if (fromRows(draft) !== fromRows(toRows(value, cols.length))) setDraft(toRows(value, cols.length)); }, [value]);
  const commit = next => { setDraft(next); onChange(fromRows(next)); };
  const cell = (i, j, val) => commit(draft.map((r, k) => k === i ? r.map((x, c) => c === j ? val : x) : r));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= draft.length) return; const next = draft.slice(); [next[i], next[j]] = [next[j], next[i]]; commit(next); };
  if (asText) return (<>
    <RichArea value={value} onChange={onChange} rows={7} paragraphs={false} tools={['i', 'tidy']} />
    <button type="button" className="link small" onClick={() => setAsText(false)}>Back to rows</button>
  </>);
  return (
    <div className="rows">
      {draft.map((r, i) => (
        <div className="rowcard" key={i}>
          <div className={'cells n' + cols.length}>
            {cols.map((c, j) => <SmartInput key={j} value={r[j]} placeholder={c} aria-label={c} onChange={val => cell(i, j, val)} />)}
          </div>
          <div className="rowtools">
            <button type="button" className="tb" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="tb" title="Move down" disabled={i === draft.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="tb" title="Remove this row" onClick={() => commit(draft.filter((_, k) => k !== i))}>✕</button>
          </div>
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="sm" onClick={() => setDraft([...draft, cols.map(() => '')])}>+ Add a row</button>
        <button type="button" className="link small" onClick={() => setAsText(true)}>Edit as text</button>
      </div>
    </div>
  );
}

// Tells the user how a QR code will print, before it is printed.
export function QrNote({ url, max }) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) return <small className="qrnote bad">Start the link with https:// or phones will not open it.</small>;
  const s = qrSpec(u, max);
  if (!s) return <small className="qrnote bad">This link is too long for a QR code.</small>;
  return <small className={'qrnote' + (s.dense ? ' bad' : '')}>
    {s.dense ? 'This link is long, so the code is crowded. A shorter link scans more reliably. ' : ''}
    Prints {s.inches.toFixed(2)} in wide with {s.mm.toFixed(2)} mm squares{s.dense ? '.' : ': sized for an office printer.'}
  </small>;
}
