// Loads a web page for the lookups. Many sites (the store's own included)
// are built in the browser and send an empty shell to a plain request, so
// when the plain page has no real text the page is opened in the Chrome or
// Edge on this computer and read after it has drawn itself.
import { safeFetch, guardPage } from './netguard.js';
import { getBrowser, findBrowser } from './pdf.js';
import { getBackend } from './backend.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
export const webError = (message, status = 400, code = 'WEB') => Object.assign(new Error(message), { status, code });
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…' };
export const decode = s => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
export const visibleText = html => decode(String(html).replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export const attr = (tag, name) => new RegExp('\\b' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag)?.slice(2).find(v => v !== undefined) || '';
export const metaOf = (html, name) => decode(attr(new RegExp('<meta[^>]+(?:property|name)\\s*=\\s*["\']' + name + '["\'][^>]*>', 'i').exec(html)?.[0] || '', 'content'));

export function checkUrl(url) {
  let u;
  const s = String(url || '').trim();
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s); } catch { throw webError('That does not look like a web address.'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') && u.hostname !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) throw webError('That does not look like a web address.');
  return u;
}

export async function loadPage(url, { minText = 400, until = null } = {}) {
  const u = checkUrl(url);
  let html = '', why = '';
  try {
    const res = await safeFetch(u.href, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' } });
    if (!res.ok) throw webError(`Could not load that page: the site answered with error ${res.status}.`, 502);
    else html = (await res.text()).slice(0, 3_000_000);
  } catch (e) { if (e.code === 'WEB') throw e; why = e.name === 'TimeoutError' ? 'the site took too long to answer' : 'the site could not be reached (' + (e.cause?.code || e.message) + ')'; }
  const text = visibleText(/<body\b[\s\S]*<\/body>/i.exec(html)?.[0] || html);
  const base = { url: u.href, html, text, title: decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').trim()), ogTitle: metaOf(html, 'og:title'), author: metaOf(html, 'author'), rendered: false };
  const thin = text.length < minText || /enable javascript|requires javascript|javascript is (required|disabled)/i.test(text.slice(0, 800));
  if (!thin) return base;
  if (!findBrowser()) {
    if (!html) throw webError(`Could not load that page: ${why}.`, 502);
    return { ...base, thin: true };
  }
  if (getBackend()) {
    try {
      const got = await getBackend().page(u.href, until ? until.source : '');
      return { url: u.href, html: got.html, text: got.text, title: got.title || base.title, ogTitle: got.ogTitle || base.ogTitle, author: got.author || base.author, rendered: true };
    } catch (e) {
      if (html) return { ...base, thin: true };
      throw webError(`Could not load that page: ${why || e.message}.`, 502);
    }
  }
  // Draw the page in a real browser and read it once the text stops changing.
  let page;
  try {
    page = await (await getBrowser()).newPage();
    await guardPage(page);
    await page.setUserAgent(UA);
    await page.setViewport({ width: 1280, height: 1800 });
    await page.goto(u.href, { waitUntil: 'networkidle2', timeout: 30000 });
    let last = -1;
    for (let i = 0; i < 10; i++) {
      const n = await page.evaluate(() => document.body ? document.body.innerText.length : 0);
      if (n === last && n > 200 && !until) break;
      last = n; await new Promise(r => setTimeout(r, 500));
    }
    // Some pages fill in their results a moment later: wait for the text that shows they are done.
    if (until) for (let i = 0; i < 16; i++) {
      if (await page.evaluate(src => new RegExp(src, 'i').test(document.body ? document.body.innerText : ''), until.source)) break;
      await new Promise(r => setTimeout(r, 500));
    }
    const got = await page.evaluate(() => {
      const main = document.querySelector('main, article, [role="main"], #main-content') || document.body;
      const meta = n => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content || '';
      for (const im of main.querySelectorAll('img')) if (im.currentSrc || im.src) im.setAttribute('src', im.currentSrc || im.src);
      return { title: document.title, ogTitle: meta('og:title'), author: meta('author'), text: main.innerText, html: main.outerHTML.slice(0, 3000000) };
    });
    return { url: u.href, html: got.html, text: got.text, title: got.title || base.title, ogTitle: got.ogTitle || base.ogTitle, author: got.author || base.author, rendered: true };
  } catch (e) {
    if (html) return { ...base, thin: true };
    throw webError(`Could not load that page: ${why || e.message}.`, 502);
  } finally { if (page) await page.close().catch(() => {}); }
}
