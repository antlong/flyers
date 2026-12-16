// Pulls an article out of a web page without any AI: headline, byline,
// paragraphs, subheads and pictures, in reading order.
import { safeFetch } from './netguard.js';
import { saveAssetBuffer } from './store.js';
import { loadPage, webError, decode, attr } from './web.js';

const strip = h => decode(String(h).replace(/<(em|i|cite)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, t, x) => /\S/.test(x.replace(/<[^>]+>/g, '')) ? '*' + x.replace(/<[^>]+>/g, '').trim() + '*' : '')
  .replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const cleanTitle = t => String(t || '').split(/\s+[|–—]\s+/)[0].trim();

// Reading-order lines from a chunk of HTML.
export function linesFrom(html, base, headline = '') {
  let region = /<article\b[\s\S]*<\/article>/i.exec(html)?.[0] || /<main\b[\s\S]*<\/main>/i.exec(html)?.[0] || /<body\b[\s\S]*<\/body>/i.exec(html)?.[0] || html;
  region = region.replace(/<(script|style|noscript|nav|footer|aside|form|svg|button|select|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const lines = [];
  let lastImg = null;
  for (const m of region.matchAll(/<(p|h1|h2|h3|h4|figcaption|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>|<img\b[^>]*>/gi)) {
    if (!m[1]) {
      const tag = m[0], src = attr(tag, 'src') || attr(tag, 'data-src');
      const w = parseInt(attr(tag, 'width'), 10);
      if (!src || /^data:|\.svg(\?|$)|logo|icon|avatar|sprite|pixel|emoji/i.test(src) || (w && w < 200)) continue;
      try { lastImg = { kind: 'img', src: new URL(decode(src), base).href, caption: strip(attr(tag, 'alt')) }; lines.push(lastImg); } catch { /* bad address */ }
      continue;
    }
    const t = strip(m[2]);
    if (!t) continue;
    const tag = m[1].toLowerCase();
    if (tag === 'figcaption') { if (lastImg) lastImg.caption = t; continue; }
    if (tag === 'li') { if (t.split(/\s+/).length >= 12 && !lines.some(l => l.text === t)) lines.push({ kind: 'p', text: t }); continue; }
    if (tag === 'p' || tag === 'blockquote') { if (!lines.some(l => l.text === t)) lines.push({ kind: 'p', text: t }); }
    else if (tag === 'h1') { if (!headline) headline = t; }
    else if (t !== headline) lines.push({ kind: 'h', text: t });
  }
  return { lines, headline };
}

export async function extractArticle(url) {
  const page = await loadPage(url, { minText: 600 });
  const { lines, headline: h1 } = linesFrom(page.html, page.url, cleanTitle(page.ogTitle));
  const headline = cleanTitle(page.ogTitle) || h1 || cleanTitle(page.title);
  const words = lines.filter(l => l.kind === 'p').reduce((n, l) => n + l.text.split(/\s+/).length, 0);
  if (words < 80) throw webError(page.thin
    ? 'That site builds its pages in the browser, and no Chrome or Edge was found on this computer to open it. Copy the text and paste it instead.'
    : 'Could not find an article on that page. Copy the text and paste it instead.', 422, 'EXTRACT');

  // Keep copies of the pictures so the issue prints without the site.
  let kept = 0;
  const out = [];
  for (const l of lines) {
    if (l.kind === 'p') out.push(l.text);
    else if (l.kind === 'h') out.push('## ' + l.text);
    else if (kept < 4) {
      try {
        const r = await safeFetch(l.src, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Mozilla/5.0 (FlyerBuilder; local)', referer: new URL(page.url).origin + '/' } });
        const type = (r.headers.get('content-type') || '').split(';')[0];
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[type];
        if (!r.ok || !ext) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 8000 || buf.length > 10_000_000) continue;
        out.push('!! ' + (l.caption || '').replace(/\s*\|\s*/g, ', ') + ' | ' + await saveAssetBuffer(buf, ext)); kept++;
      } catch { /* picture skipped */ }
    }
  }
  return { headline, byline: page.author ? 'By ' + page.author.replace(/^by\s+/i, '') : '', text: out.join('\n\n'), words, pictures: kept, rendered: page.rendered };
}
