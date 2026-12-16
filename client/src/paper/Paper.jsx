import { useLayoutEffect, useRef, useState, useEffect, forwardRef, createContext, useContext } from 'react';
import qrcode from 'qrcode-generator';
import { pages as splitPages, pageName, lookOf, paperOf, railOf, storyCols, storyHalf, GROUPS, TYPES, blockTitle, blockHasGap } from '@shared/blocks.js';
import { featureParts, parsePhoto, withAutoPull } from '@shared/article.js';
import { wordSearch } from '@shared/puzzle.js';
import './paper.css';

/* ---------- inline text: *italic*, **bold**, [gap] ---------- */
export function inline(s) {
  return String(s ?? '').split(/(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|\[[^\]\n]{1,80}\])/g).map((p, i) => {
    if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.length > 2 && p.startsWith('*') && p.endsWith('*')) return <em key={i}>{p.slice(1, -1)}</em>;
    if (p.length > 2 && p.startsWith('[') && p.endsWith(']') && /[A-Za-z]/.test(p)) return <mark className="gap" key={i}>{p}</mark>;
    return p;
  });
}
const paraList = s => String(s || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
const lines = s => String(s || '').split('\n').map(l => l.trim()).filter(Boolean);
function Paras({ text }) {
  return paraList(text).map((p, i) => (
    <p key={i}>{p.split('\n').map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>
  ));
}

// QR codes are drawn locally as vector squares, so they stay sharp at any
// printer resolution. Sizing follows print practice for office printers:
// every square is a whole number of 300 dpi dots (so 600 dpi too), never
// smaller than 6 dots (0.5 mm), with the full four-square quiet margin, pure
// black on white, and an overall width of at least about 0.8 inch.
// The smallest square, in 300-per-inch dots, that this printer has shown it prints scannably (from the test sheet).
let QR_MIN = 7;
export const setQrMin = n => { QR_MIN = [5, 6, 7, 8].includes(Number(n)) ? Number(n) : 7; };
// Codes in the foot band sit where an inkjet prints least sharply, so until the
// test sheet shows otherwise they are never drawn at the bare minimum there.
const Edge = createContext(false);
export function qrSpec(url, max = 1.2, lift = false) {
  const text = String(url || '').trim();
  if (!text) return null;
  try {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), units = n + 8;
    const QR_MIN_HERE = Math.min(10, QR_MIN + (lift ? 1 : 0));
    let dots = QR_MIN_HERE;   // never under the printer's proven minimum (7 dots, 0.6 mm, until the test sheet says otherwise)
    for (const k of [10, 9, 8, 7, 6].filter(k => k > QR_MIN_HERE)) if (units * k / 300 <= max) { dots = k; break; }
    return { q, n, units, dots, inches: units * dots / 300, mm: dots / 300 * 25.4, dense: n > 45 };
  } catch { return null; }
}
// A code at one exact square size, for the printer test sheet.
export function QRAt({ url, dots }) {
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), units = n + 8, inches = units * dots / 300;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return <svg className="qr" style={{ width: inches + 'in', height: inches + 'in' }} viewBox={`-4 -4 ${units} ${units}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={units} height={units} fill="#fff" /><path d={d} fill="#000" /></svg>;
}
function QR({ url, max }) {
  const spec = qrSpec(url, max, useContext(Edge));
  if (!spec) return null;
  const { q, n, units, inches } = spec;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return (
    <svg className="qr" style={{ width: inches + 'in', height: inches + 'in' }} viewBox={`-4 -4 ${units} ${units}`} shapeRendering="crispEdges" role="img" aria-label="QR code">
      <rect x="-4" y="-4" width={units} height={units} fill="#fff" /><path d={d} fill="#000" />
    </svg>
  );
}

const Pic = ({ src, caption }) => src ? (
  <figure className="pic"><img className="tone" src={src} alt="" />{caption && <figcaption>{inline(caption)}</figcaption>}</figure>
) : null;
const Kick = ({ t }) => t ? <div className="kick">{inline(t)}</div> : null;
const By = ({ t }) => t ? <div className="by">{inline(t)}</div> : null;
const Bar = ({ t }) => t ? <div className="bar"><span>{inline(t)}</span></div> : null;
const cell = l => l.split('|').map(s => s.trim());
// Rows of a list block; the layout engine may have shortened it (cap) to make room.
const rows = b => { const all = lines(b.items); return b.cap > 0 ? all.slice(0, b.cap) : all; };
const Scan = ({ b, max = 0.95 }) => b.url ? <div className="scan"><QR url={b.url} max={max} />{b.urlLabel && <span>{inline(b.urlLabel)}</span>}</div> : null;
function Puzzle({ b }) {
  const p = wordSearch(b.items, b.id);
  if (!p.size) return null;
  const hit = new Set(b.key ? p.placed.flatMap(w => w.cells) : []);
  return (<>
    <div className={'ws' + (b.key ? ' key' : '')} style={{ '--n': p.size }}>
      {p.grid.flatMap((r, y) => r.map((c, x) => <i key={y * p.size + x} className={hit.has(y * p.size + x) ? 'hit' : undefined}>{c}</i>))}
    </div>
    {!b.key && <div className="ws-words">{p.placed.map(w => w.word).sort().join(' · ')}</div>}
  </>);
}
function Poll({ b }) {
  const opts = lines(b.items).map(l => { const m = /^(.*?)\s*\|\s*(\d+)\s*$/.exec(l); return m ? { t: m[1], n: Number(m[2]) } : { t: l.replace(/\s*\|\s*$/, ''), n: null }; });
  const total = opts.reduce((n, o) => n + (o.n || 0), 0);
  const results = total > 0;
  return (<>
    {b.question && <p className="pq">{inline(b.question)}</p>}
    {opts.map((o, i) => results ? (
      <div className="pr" key={i}><div className="pr-l"><span>{inline(o.t)}</span><b>{Math.round((o.n || 0) / total * 100)}%</b></div><div className="pr-b"><i style={{ width: Math.max(1, (o.n || 0) / total * 100) + '%' }} /></div></div>
    ) : <div className="po" key={i}><span className="box" />{inline(o.t)}</div>)}
    {results && <div className="pr-n">{total} vote{total === 1 ? '' : 's'}</div>}
  </>);
}

// Long-form body: subheads (## ), pull quotes (> ), pictures (!! ) and Q&A questions (Q: ).
// A long feature is rendered in two parts, one per side of the sheet.
function FeatureBody({ text, qa, drop = true, end = true, cutEnd = false, contStart = false }) {
  const ps = paraList(text);
  const plain = p => !p.startsWith('## ') && !p.startsWith('> ') && !p.startsWith('!! ') && !(qa && p.startsWith('Q: '));
  const first = ps.findIndex(plain);
  let last = -1; ps.forEach((p, i) => { if (plain(p)) last = i; });
  return ps.map((p, i) => {
    if (p.startsWith('## ')) return <h4 className="sub" key={i}>{inline(p.slice(3))}</h4>;
    if (p.startsWith('> ')) return <blockquote className="pull" key={i}>{inline(p.slice(2))}</blockquote>;
    if (p.startsWith('!! ')) { const ph = parsePhoto(p); return ph.url ? <figure className="pic inl" key={i}><img className="tone" src={ph.url} alt="" />{ph.caption && <figcaption>{inline(ph.caption)}</figcaption>}</figure> : null; }
    if (qa && p.startsWith('Q: ')) return <p className="qq" key={i}>{inline(p.slice(3))}</p>;
    const t = qa ? p.replace(/^A: /, '') : p;
    const cls = [drop && i === first ? 'first' : '', cutEnd && i === last ? 'cut' : '', contStart && i === first ? 'cont' : ''].filter(Boolean).join(' ');
    return <p key={i} className={cls || undefined}>{t.split('\n').map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}{end && i === last && <span className="end"> †</span>}</p>;
  });
}
function FeaturePic({ b }) {
  return <><img className="tone" src={b.image} alt="" />{(b.caption || b.credit) && <figcaption>{inline(b.caption)}{b.credit && <span className="credit"> {b.credit}</span>}</figcaption>}</>;
}

// The layout engine may show fewer pull quotes to save room. The text itself is never changed.
export function trimPulls(body, mode) {
  if (mode !== 'one' && mode !== 'none') return body;
  let kept = 0;
  return String(body || '').split(/\n\s*\n/).filter(p => !p.trim().startsWith('> ') || (mode === 'one' && kept++ === 0)).join('\n\n');
}

// The feature text as it prints: an automatic pull quote if it has none, fewer pull quotes if room is short.
export const shownBody = (b, design = {}) => trimPulls(design.autoPull === false ? b.body : withAutoPull(b.body), design.pulls);
// Headlines are sized by their own length: three words shout, a full sentence speaks.
const plain = t => String(t || '').replace(/[*\[\]]/g, '').trim();
export function headScale(text, design = {}) {
  if (design.headFit === false || design.heads === 'plain') return 1;
  const t = String(text || '').replace(/[*\[\]]/g, '').trim(), n = t.length;
  const longest = Math.max(0, ...t.split(/\s+/).map(w => w.length));
  if (!n) return 1;
  if (n <= 12 && longest <= 9) return 1.5;
  if (n <= 22 && longest <= 11) return 1.28;
  if (n <= 40) return 1.08;
  if (n <= 64) return 0.94;
  return 0.82;
}
const Note = ({ t }) => t ? <div className="fnote">{inline(t)}</div> : null;

function Block({ b: raw, at: at0, design = {}, page = 0, meta = {}, flow = 0, half = false }) {
  const sc = half ? Math.max(1, Math.floor((flow || design.cols) / 2)) : storyCols(raw, flow || design.cols, design);
  // A half-width story takes half the page's columns; the measuring code is told so.
  const at = half ? cls => ({ ...at0(cls.replace(' span', ' halfw')), 'data-w': (flow || design.cols) / 2 }) : at0;
  const b = raw.type === 'feature' ? { ...raw, body: shownBody(raw, design) } : raw;
  const hs = t => ({ '--hs': headScale(t, design) });
  switch (b.type) {
    case 'feature': { const parts = b.split > 0 ? featureParts(b.body, b.split, b.more) : null; const jump = parts && parts.length > 1; const sp = jump ? { first: parts[0].text, cut: parts[0].cut } : null; return (<>
      <header {...at('feat-head span')}>
        <div className="filed"><span>File No. {meta.issue}</span><span>{meta.date}</span><span>{b.format === 'qa' ? 'Interview' : 'Reported'}</span></div>
        <Kick t={b.kicker} /><h2 style={hs(b.headline)} data-t={plain(b.headline)}>{inline(b.headline)}</h2>{b.deck && <div className="deck">{inline(b.deck)}</div>}<By t={b.byline} />
      </header>
      {b.image && b.imageWide && <figure {...at('feat-pic span')}><FeaturePic b={b} /></figure>}
      <div {...at('blk bare flowing feat-body' + (b.format === 'qa' ? ' qa' : ''))}>
        {b.image && !b.imageWide && <figure className="pic"><FeaturePic b={b} /></figure>}
        <FeatureBody text={jump ? sp.first : b.body} qa={b.format === 'qa'} end={!jump} cutEnd={!!jump && sp.cut} />
        {!jump && b.sources && <p className="src"><b>Sources</b>{inline(b.sources)}</p>}
        {jump && <p className="jumpto">{(design.pages || 2) > 2 ? 'Continued on page ' + (page + 2) : 'Continued on the other side'}</p>}
      </div>
    </>); }
    case 'lead': if (sc) return (
      <article {...at('blk bare span story lead')} style={{ '--sc': sc }}>
        <header className="st-head"><Kick t={b.kicker} /><h2 style={hs(b.headline)} data-t={plain(b.headline)}>{inline(b.headline)}</h2>{b.deck && <div className="deck">{inline(b.deck)}</div>}<By t={b.byline} /></header>
        <div className="st-body"><Pic src={b.image} caption={b.caption} /><Paras text={b.body} /></div>
      </article>
    ); else return (<>
      <header {...at('lead-head' + (b.wide ? ' span' : ''))}>
        <Kick t={b.kicker} /><h2 style={hs(b.headline)} data-t={plain(b.headline)}>{inline(b.headline)}</h2>{b.deck && <div className="deck">{inline(b.deck)}</div>}
      </header>
      <div {...at('blk bare flowing lead-body')}><Pic src={b.image} caption={b.caption} /><By t={b.byline} /><Paras text={b.body} /></div>
    </>);
    case 'article': if (sc) return (
      <article {...at('blk span story')} style={{ '--sc': sc }}>
        <header className="st-head"><Kick t={b.kicker} /><h3 style={hs(b.headline)}>{inline(b.headline)}</h3><By t={b.byline} /></header>
        <div className="st-body"><Pic src={b.image} caption={b.caption} /><Paras text={b.body} /></div>
      </article>
    ); else return (
      <article {...at('blk flowing')}><Kick t={b.kicker} /><h3>{inline(b.headline)}</h3><By t={b.byline} /><Pic src={b.image} caption={b.caption} /><Paras text={b.body} /></article>
    );
    case 'review': {
      const r = Number(b.rating) || 0;
      return (
        <article {...at('blk review')}>
          <Kick t="Review" />
          {b.image && <img className="cover tone" src={b.image} alt="" />}
          <h3>{inline(b.title)}</h3>
          {b.author && <div className="au">{inline(b.author)}</div>}
          {r > 0 && <div className="rate" aria-label={r + ' of 5'}>{[1, 2, 3, 4, 5].map(i => <span key={i} className={i <= r ? 'on' : i - 0.5 === r ? 'half' : 'off'}>†</span>)}</div>}
          <Paras text={b.body} />
          {(b.reviewer || b.url) && <div className="rv-foot">{b.url ? <span className="rv-qr"><QR url={b.url} max={1} /><i>Scan to<br />get it</i></span> : <span />}{b.reviewer && <div className="sig">{inline(b.reviewer)}</div>}</div>}
        </article>
      );
    }
    case 'briefs': return (
      <section {...at('blk bare briefs flowing')}><Bar t={b.heading} />
        {paraList(b.items).map((p, i) => {
          const c = p.indexOf(':');
          return c > 0 && c < 90 ? <p key={i}><strong>{inline(p.slice(0, c + 1))}</strong>{inline(p.slice(c + 1))}</p> : <p key={i}>{inline(p)}</p>;
        })}
      </section>
    );
    case 'list': return (
      <section {...at('blk bare list')}><Bar t={b.heading} />
        {rows(b).map((l, i) => { const p = cell(l); return (
          <div className={'li' + (b.numbered ? ' num' : '')} key={i}>{b.numbered && <span className="rk">{i + 1}</span>}<div className="lb"><span className="t">{inline(p[0] || '')}</span>{p[1] && <>, {inline(p[1])}</>}{p[2] && <span className="n">{inline(p[2])}</span>}</div></div>
        ); })}
      </section>
    );
    case 'overheard': return (
      <section {...at('blk bare overheard')}><Bar t={b.heading} />
        {rows(b).map((l, i) => { const p = cell(l); const q = (p[0] || '').replace(/^[“"]|[”"]$/g, ''); return (
          <div className="oh" key={i}><p className="ohq">“{inline(q)}”</p>{p[1] && <div className="ohw">{inline(p[1])}</div>}</div>
        ); })}
      </section>
    );
    case 'events': return (
      <section {...at('blk bare events' + (b.wide ? ' span' : ''))}><Bar t={b.heading} />
        <div className="ev-grid">{lines(b.items).map((l, i) => { const p = cell(l); return (
          <div className="ev" key={i}><div className="ev-d">{inline(p[0] || '')}</div>{p[1] && <div className="ev-t">{inline(p[1])}</div>}{p[2] && <div className="ev-x">{inline(p[2])}</div>}</div>
        ); })}</div>
      </section>
    );
    case 'callout': return (
      <aside {...at('blk callout' + (b.invert ? ' inv' : '') + (b.wide ? ' span' : ''))}>
        <div className="co-t">{b.heading && <h3>{inline(b.heading)}</h3>}<Paras text={b.body} />{b.urlLabel && <div className="co-u">{inline(b.urlLabel)}</div>}</div>
        {b.url && <QR url={b.url} max={b.wide ? 1.3 : 1.2} />}
      </aside>
    );
    case 'films': return (
      <section {...at('blk bare list films' + (b.wide ? ' span' : ''))}><Bar t={b.heading} />
        <div className={b.wide ? 'ev-grid' : undefined}>{rows(b).map((l, i) => { const p = cell(l); return (
          <div className="li" key={i}><div className="lb"><span className="t">{inline(p[0] || '')}</span>{p[1] && <> ({inline(p[1])})</>}{p[2] && <span className="w">{inline(p[2])}</span>}{p[3] && <span className="n">{inline(p[3])}</span>}</div></div>
        ); })}</div>
        <Scan b={b} />
      </section>
    );
    case 'music': return (
      <section {...at('blk bare list music')}><Bar t={b.heading} />
        {rows(b).map((l, i) => { const p = cell(l); return (
          <div className="li" key={i}><div className="lb"><b>{inline(p[0] || '')}</b>{p[1] && <>, <span className="t">{inline(p[1])}</span></>}{p[2] && <span className="w">{inline(p[2])}</span>}{p[3] && <span className="n">{inline(p[3])}</span>}</div></div>
        ); })}
        <Scan b={b} />
      </section>
    );
    case 'voices': return (
      <section {...at('blk bare voices')}><Bar t={b.heading} />
        {rows(b).map((l, i) => { const p = cell(l); return (
          <div className="vo" key={i}><p>{inline(p[0] || '')}</p>{p[1] && <div className="ohw">{inline(p[1])}</div>}</div>
        ); })}
        <Scan b={b} />
      </section>
    );
    case 'poll': return (
      <section {...at('blk poll')}><Kick t={b.heading} /><Poll b={b} /><Scan b={b} /></section>
    );
    case 'puzzle': return (
      <section {...at('blk bare puzzle')}><Bar t={b.heading} /><Puzzle b={b} />{b.note && <div className="ws-note">{inline(b.note)}</div>}</section>
    );
    case 'slip': return (
      <aside {...at('blk slip' + (b.wide ? ' span' : ''))}>
        <div className="cut">✂ cut here</div>
        {b.heading && <h3>{inline(b.heading)}</h3>}<Paras text={b.body} />
        {Array.from({ length: Number(b.slipLines) || 4 }, (_, i) => <div className="wl" key={i} />)}
        <div className="wn"><span>Name</span><i /></div>
      </aside>
    );
    case 'ads': return (
      <section {...at('blk bare ads' + (b.wide ? ' span' : ''))}><Bar t={b.heading} />
        <div className={b.wide ? 'ev-grid' : undefined}>{lines(b.items).map((l, i) => { const p = cell(l); return (
          <div className="ad" key={i}>{p[0] && <b>{inline(p[0])}. </b>}{inline(p[1] || '')}{p[2] && <span className="ac">{/[.!?]$/.test(p[1] || '') ? ' ' : '. '}{inline(p[2].charAt(0).toUpperCase() + p[2].slice(1))}.</span>}</div>
        ); })}</div>
      </section>
    );
    case 'facts': return (
      <section {...at('blk bare facts')}><Bar t={b.heading} />
        {lines(b.items).map((l, i) => { const p = cell(l); return <div className="fr" key={i}><b>{inline(p[0] || '')}</b><span>{inline(p.slice(1).join(' | '))}</span></div>; })}
        <Note t={b.note} />
      </section>
    );
    case 'numbers': { const list = lines(b.items); return (
      <section {...at('blk bare numbers' + (b.wide ? ' span' : ''))}><Bar t={b.heading} />
        <div className="ng" style={{ '--n': Math.min(list.length, design.cols || 3) }}>{list.map((l, i) => { const p = cell(l); return <div className="nr" key={i}><div className="nf">{inline(p[0] || '')}</div><div className="nw">{inline(p.slice(1).join(' | '))}</div></div>; })}</div>
        <Note t={b.note} />
      </section>
    ); }
    case 'timeline': return (
      <section {...at('blk bare timeline')}><Bar t={b.heading} />
        {lines(b.items).map((l, i) => { const p = cell(l); return <div className="tr" key={i}><div className="tw">{inline(p[0] || '')}</div><div>{inline(p.slice(1).join(' | '))}</div></div>; })}
        <Note t={b.note} />
      </section>
    );
    case 'filler': return (
      <div {...at('blk filler')}><div className="dag">†</div><p className="q">{inline(b.text)}</p>{b.attribution && <div className="att">{inline(b.attribution)}</div>}</div>
    );
    case 'art': return b.image ? (
      <figure {...at('blk bare art')}><img className="tone" src={b.image} alt="" />{b.caption && <figcaption>{inline(b.caption)}</figcaption>}</figure>
    ) : null;
    default: return null;
  }
}

// The worn-woodtype filters of the Rough Cut look. On screen they are applied
// live; at export the same pieces are redrawn as opaque pictures (App.jsx).
export const roughFilter = (id, k = 1) => id === 'rc-press'
  ? `<filter id="${id}${k === 1 ? '' : '-x'}" x="-2%" y="-8%" width="104%" height="116%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${0.05 / k}" numOctaves="3" seed="8" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="${3.2 * k}" xChannelSelector="R" yChannelSelector="G" result="r"/><feTurbulence type="fractalNoise" baseFrequency="${0.3 / k}" numOctaves="2" seed="4" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 16 -11" result="h"/><feComposite in="r" in2="h" operator="out"/></filter>`
  : `<filter id="${id}${k === 1 ? '' : '-x'}" x="-2%" y="-8%" width="104%" height="116%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${0.05 / k}" numOctaves="3" seed="21" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="${2.2 * k}" xChannelSelector="R" yChannelSelector="G" result="r"/><feTurbulence type="fractalNoise" baseFrequency="${0.22 / k}" numOctaves="2" seed="11" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 18 -12" result="h"/><feComposite in="r" in2="h" operator="out"/></filter>`;
const RoughDefs = () => <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }} dangerouslySetInnerHTML={{ __html: '<defs>' + roughFilter('rc-press') + roughFilter('rc-worn') + '</defs>' }} />;

// Shrinks the masthead name until it fits on one line.
function FitName({ text, max }) {
  const box = useRef(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { document.fonts?.ready.then(() => setTick(t => t + 1)); }, []);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const sp = el.firstElementChild; let size = max;
    el.style.fontSize = size + 'pt';
    while (size > 18 && sp.offsetWidth > el.clientWidth) { size -= 2; el.style.fontSize = size + 'pt'; }
  }, [text, max, tick]);
  return <div className="mast-name" ref={box}><span>{text}</span></div>;
}

// What the inside pages hold, for the teasers over the nameplate. Chosen in
// reading order of interest: stories first, then the things people turn to.
const TEASE = ['lead', 'article', 'review', 'numbers', 'timeline', 'poll', 'puzzle', 'films', 'music', 'voices', 'events', 'facts', 'list'];
export function teasers(groups, design) {
  const out = [];
  groups.forEach((g, i) => { if (i > 0) for (const b of g) if (TEASE.includes(b.type) && !blockHasGap(b) && blockTitle(b)) out.push({ b, page: i }); });
  out.sort((x, y) => TEASE.indexOf(x.b.type) - TEASE.indexOf(y.b.type));
  const seen = new Set(), picks = [];
  for (const t of out) { if (seen.has(t.b.type)) continue; seen.add(t.b.type); picks.push(t); if (picks.length === (paperOf(design).w < 7 ? 2 : paperOf(design).w > 9 ? 4 : 3)) break; }
  return picks.map(t => ({ id: t.b.id, label: t.b.type === 'review' ? 'Review' : ['lead', 'article'].includes(t.b.type) ? (t.b.kicker || 'Story') : (GROUPS.find(x => x.types.includes(t.b.type))?.name || TYPES[t.b.type].label), title: String(blockTitle(t.b)).replace(/[*\[\]]/g, ''), where: pageName(t.page, design.pages || 2, true) }));
}
// The section a page mostly holds, for its running head.
export function sectionOf(g, carried) {
  if (carried) return 'The feature';
  const n = {};
  for (const b of g) { const s = GROUPS.find(x => x.types.includes(b.type)); if (s && s.name !== 'Layout') n[s.name] = (n[s.name] || 0) + (b.type === 'feature' ? 5 : 1); }
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : '';
}

// Short stories that follow one another are set in pairs across a wide page.
export function duos(list, flow, design) {
  const out = [];
  for (const b of list) {
    const last = out[out.length - 1];
    if (storyHalf(b, flow, design) && last && last.length === 1 && storyHalf(last[0], flow, design)) last.push(b);
    else out.push([b]);
  }
  return out;
}
export function paperVars(design) {
  const look = lookOf(design), own = design.type === 'look' && look.text;
  const serif = design.type === 'serif' || !!own;
  const color = design.mode === 'color';
  const d = { compact: ['.09in', '.45em', -0.03], regular: ['.13in', '.6em', 0], roomy: ['.17in', '.75em', 0.04] }[design.density] || ['.13in', '.6em', 0];
  const small = design.photos === 'small';
  const paper = paperOf(design);
  return {
    '--pw': paper.w + 'in', '--ph': paper.h + 'in', '--pad': paper.pad, '--gap': paper.gap, '--k': String(paper.k), '--hcap': (44.6 * paper.k).toFixed(1) + 'pt',
    '--pt': design.bodyPt + 'pt',
    '--body': own || (serif ? "'Source Serif 4',Georgia,serif" : "'Inter',Arial,sans-serif"),
    '--lh': String((own ? look.lh || 1.34 : serif ? 1.34 : 1.3) + d[2] - (design.lead === 'tight' ? 0.05 : 0)),
    '--bgap': d[0], '--pgap': d[1],
    '--cols': String(design.cols),
    '--rule': design.rules === 'off' ? '0 none transparent' : '.5pt solid #000',
    '--align': design.align === 'left' ? 'left' : 'justify',
    // Greyscale is the default: one ink, pictures converted. Colour is opt-in.
    '--accent': color ? '#c61600' : '#000',
    '--soft': color ? '#c4c4c4' : '#b0b0b0',
    '--imgf': design.images === 'hard' ? 'grayscale(1) contrast(1.9) brightness(1.05)' : color ? 'none' : 'grayscale(1) contrast(1.12)',
    '--pich': small ? '1.85in' : '3in', '--fpich': small ? '1.9in' : '2.7in', '--cover': small ? '.68in' : '.82in'
  };
}

export const Paper = forwardRef(function Paper({ doc, live = false, selectedId, onSelect, stats = [], guides = false, zoom = 1 }, ref) {
  const m = doc.meta;
  const groups = splitPages({ blocks: doc.blocks.filter(b => !b.off) });
  // Blocks pinned to the foot of their side sit in a band under the columns.
  const anchors = groups.map(g => g.filter(b => b.anchor && b.type !== 'feature'));
  // A feature too long for its side carries over to the top of the next one.
  const carry = {};
  groups.forEach((g, i) => { const f = g.find(b => b.type === 'feature' && b.split > 0); if (f) featureParts(shownBody(f, doc.design), f.split, f.more).forEach((part, k, all) => { if (k > 0) carry[i + k] = { f, part, from: i + k - 1, last: k === all.length - 1 }; }); });
  for (const k of Object.keys(carry)) while (groups.length <= Number(k)) groups.push([]);
  setQrMin(doc.design.qrDots);
  const look = lookOf(doc.design), paper = paperOf(doc.design);
  // The rail: short items the layout engine has stood down the side of a page.
  const railSpec = railOf(doc.design);
  const railed = groups.map(g => railSpec ? g.filter(b => b.rail && !b.anchor) : []);
  const plate = doc.design.plate && doc.design.plate !== 'auto' && !(doc.design.plate === 'own' && look.plate !== 'own') ? doc.design.plate : look.plate;
  const showSky = doc.design.teasers === 'on' || (doc.design.teasers !== 'off' && look.sky);
  let sky = showSky ? teasers(groups, doc.design) : [];
  // While the layout engine measures the feature on its own, the teasers' room is held open.
  if (showSky && doc.design.skyHold && sky.length < 2) sky = [{ id: 'h1', label: '.', title: '.', where: '.' }, { id: 'h2', label: '.', title: '.', where: '.' }];
  const tag = String(m.tagline || '').split('†').map((t, i) => <span key={i}>{i > 0 && <span className="acc">†</span>}{inline(t)}</span>);
  const at = b => cls => ({
    className: cls + (live && selectedId === b.id ? ' sel' : ''),
    'data-bid': b.id,
    onClick: live ? e => { e.stopPropagation(); onSelect?.(b.id); } : undefined
  });
  return (
    <div className={'paper theme-' + (doc.design.theme || 'ink') + ' look-' + look.id + ' plate-' + plate + (live ? ' live' : '')} ref={ref} style={{ ...paperVars(doc.design), zoom: live ? zoom : undefined }}>
      {look.baked && <RoughDefs />}
      <style>{`@page{size:${paper.w}in ${paper.h}in;margin:0}`}</style>
      {groups.map((g, i) => (
        <section className={'page' + (live && stats[i]?.over ? ' over' : '')} key={i} style={doc.design.headUp?.[i] > 1 ? { '--hu': doc.design.headUp[i] } : undefined}>
          {i === 0 && sky.length > 1 && <div className="sky" style={{ '--sk': sky.length }}>{sky.map(t => <div className="sk" key={t.id}><b>{t.label}</b><span>{t.title}</span><i>{t.where}</i></div>)}</div>}
          {i === 0 ? (
            <header className={'mast' + (doc.design.mast === 'compact' ? ' compact' : '')}>
              <div className="mast-top"><span>No. {m.issue}</span><span>{inline(m.strap)}</span><span>{m.date}</span></div>
              <div className="mast-main">{m.logo && <img className="logo" src={m.logo} alt="" />}<FitName text={m.name} max={Math.round((doc.design.mast === 'compact' ? 52 : 84) * paper.k * (plate === 'black' ? 1.12 : plate === look.plate && look.plateK || 1))} /></div>
              {m.tagline && <div className="mast-tag">{tag}</div>}
            </header>
          ) : (
            <header className="run"><b>{m.name}</b>{doc.design.labels !== false && <i>{sectionOf(g, !!carry[i] && g.length < 2)}</i>}<span>No. {m.issue}, {m.date}</span></header>
          )}
          <div className={'flow-wrap' + (railed[i].length ? ' railed' : '')} style={railed[i].length ? { '--railw': railSpec.w + 'in' } : undefined}>
            <div className={'flow' + (railed[i].length ? ' main' : '') + (doc.design.even ? ' even' : '')} data-cols={railed[i].length ? railSpec.cols : doc.design.cols} style={railed[i].length ? { '--cols': railSpec.cols } : undefined}>
              {carry[i] && <div {...at(carry[i].f)('blk bare flowing feat-body carry' + (carry[i].f.format === 'qa' ? ' qa' : ''))}>
                <div className="jumphead"><b>{inline(carry[i].f.headline)}</b><span>Continued from {pageName(carry[i].from, doc.design.pages || 2)}</span></div>
                <FeatureBody text={carry[i].part.text} qa={carry[i].f.format === 'qa'} drop={false} contStart={carry[i].part.cont} end={carry[i].last} cutEnd={!carry[i].last && carry[i].part.cut} />
                {!carry[i].last && <p className="jumpto">Continued on page {i + 2}</p>}
                {carry[i].last && carry[i].f.sources && <p className="src"><b>Sources</b>{inline(carry[i].f.sources)}</p>}
              </div>}
              {duos(g.filter(b => !(b.anchor && b.type !== 'feature') && !railed[i].includes(b)), railed[i].length ? railSpec.cols : doc.design.cols, doc.design).map(it => it.length > 1
                ? <div className="span duo" key={it[0].id}>{it.map(b => <Block key={b.id} b={b} at={at(b)} design={doc.design} page={i} meta={m} flow={doc.design.cols} half />)}</div>
                : <Block key={it[0].id} b={it[0]} at={at(it[0])} design={doc.design} page={i} meta={m} flow={railed[i].length ? railSpec.cols : doc.design.cols} />)}
            </div>
            {railed[i].length > 0 && <div className="flow railcol" data-cols="1">{railed[i].map(b => <Block key={b.id} b={{ ...b, wide: false }} at={at(b)} design={doc.design} page={i} meta={m} flow={1} />)}</div>}
            {live && guides && <div className="guide">{Array.from({ length: doc.design.cols }, (_, k) => <i key={k} />)}</div>}
          </div>
          {anchors[i]?.length > 0 && <div className="anchors" style={{ gridTemplateColumns: `repeat(${paper.w < 7 ? 1 : Math.min(doc.design.cols, anchors[i].filter(b => !b.wide).length || 1)}, 1fr)` }}>
            <Edge.Provider value={doc.design.edgeQr !== 'ok'}>{anchors[i].map(b => <div className={'anch' + (b.wide ? ' wide' : '')} key={b.id}><Block b={b} at={at(b)} design={doc.design} flow={1} /></div>)}</Edge.Provider>
          </div>}
          <footer className="folio"><span>{inline(m.footer)}</span><span>{i + 1}</span></footer>
        </section>
      ))}
    </div>
  );
});
