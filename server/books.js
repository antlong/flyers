// Book lookup by ISBN. Uses public book databases, never the Anthropic key.
//   1. Open Library, edition record: exact title of this printing
//   2. Open Library, search: fills in a missing cover from the same work
//   3. Google Books: needs your own free key (its shared keyless quota is
//      usually used up, which Google reports as error 429)
import { safeFetch } from './netguard.js';
import { getSettings, googleKey, saveAssetBuffer } from './store.js';
import { loadPage } from './web.js';
import { isbn13, validIsbn } from '../shared/isbn.js';

const fail = (message, status, code = 'ISBN') => Object.assign(new Error(message), { status, code });

async function getJSON(url) {
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'FlyerBuilder/5 (local app)', accept: 'application/json' } }); }
  catch (e) { throw Object.assign(new Error(e.name === 'TimeoutError' ? 'timed out' : 'not reachable' + (e.cause?.code ? ' (' + e.cause.code + ')' : '')), { net: true }); }
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw Object.assign(new Error(String(body?.error?.message || 'error ' + r.status).replace(/key=[\w-]+/g, 'key=…').slice(0, 220)), { http: r.status });
  return body || {};
}

export { isbn13, validIsbn };

// The store's own catalog: every title it can sell, with price and availability.
// Read the same way a customer's browser reads it, from the public search page.
export const siteBase = url => { const u = String(url || '').trim().replace(/\/+$/, ''); return !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u; };
export function parseCatalog(text, html, base) {
  if (/no matches found|showing 0 of 0/i.test(text)) return null;
  const eisbn = /href="\/item\/([\w-]+)"/.exec(html || '')?.[1];
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  const by = lines.findIndex((l, i) => i > 0 && /^by\s+\S/i.test(l) && /^published:/i.test(lines[i + 2] || ''));
  if (!eisbn || by < 1) return null;
  const after = lines.slice(by + 1, by + 9);
  const price = after.find(l => /^\$\d[\d,]*\.\d{2}$/.test(l)) || '';
  const pub = after.find(l => /^published:/i.test(l)) || '';
  const avail = after.find(l => /^(in stock|available|on order|special order|out of stock|not yet published|pre-?order|\d+ (on hand|in stock))/i.test(l)) || '';
  return { title: lines[by - 1], author: lines[by].replace(/^by\s+/i, ''), binding: after[0] && !/^published:/i.test(after[0]) ? after[0] : '',
    published: pub.replace(/^published:\s*/i, ''), price, availability: avail, eisbn,
    storeUrl: `${base}/item/${eisbn}`, image: `https://cdn1.bookmanager.com/i/n?b=${eisbn}` };
}
async function storeCatalog(n13, profile) {
  const base = siteBase(profile.url);
  if (!base) return null;
  const page = await loadPage(`${base}/browse/filter/t/${n13}`, { minText: 100000, until: /showing \d+ (to \d+ )?of \d+ results|no matches found/ });
  if (!page.rendered) return null;
  const hit = parseCatalog(page.text, page.html, base);
  if (hit?.image) {
    // Keep a copy of the cover so the issue prints without the store site.
    try {
      const r = await safeFetch(hit.image, { signal: AbortSignal.timeout(10000), headers: { referer: base + '/' } });
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[(r.headers.get('content-type') || '').split(';')[0]];
      const buf = r.ok && ext ? Buffer.from(await r.arrayBuffer()) : null;
      if (buf && buf.length > 3000) hit.image = await saveAssetBuffer(buf, ext);
    } catch { /* the remote cover is used instead */ }
  }
  return hit;
}

const SOURCES = [
  ['Open Library', async n => {
    const d = (await getJSON(`https://openlibrary.org/api/books?bibkeys=ISBN:${n}&format=json&jscmd=data`))['ISBN:' + n];
    return d && { title: d.title || '', subtitle: d.subtitle || '', author: (d.authors || []).map(a => a.name).join(', '), image: d.cover?.large || d.cover?.medium || '', exact: true };
  }],
  ['Open Library search', async n => {
    const d = (await getJSON(`https://openlibrary.org/search.json?isbn=${n}&fields=title,author_name,cover_i&limit=1`)).docs?.[0];
    return d && { title: d.title || '', author: (d.author_name || []).join(', '), image: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '' };
  }],
  ['Google Books', async (n, key) => {
    const v = (await getJSON(`https://www.googleapis.com/books/v1/volumes?q=isbn:${n}&maxResults=1&country=US` + (key ? '&key=' + encodeURIComponent(key) : ''))).items?.[0]?.volumeInfo;
    const img = v?.imageLinks?.thumbnail || v?.imageLinks?.smallThumbnail || '';
    return v && { title: v.title || '', subtitle: v.subtitle || '', author: (v.authors || []).join(', '), image: img.replace(/^http:/, 'https:').replace('&edge=curl', ''), exact: true };
  }]
];

export async function lookup(code) {
  const n = String(code || '').replace(/[^0-9Xx]/g, '').toUpperCase();
  if (n.length !== 10 && n.length !== 13) throw fail('An ISBN has 10 or 13 digits. This one has ' + n.length + '.', 400);
  if (!validIsbn(n)) throw fail(`${n} is not a valid ISBN: the check digit is wrong, so a digit was probably mistyped.`, 400);
  const settings = await getSettings();
  const key = googleKey(settings);
  const out = { isbn: isbn13(n), title: '', author: '', image: '', source: '' };
  // The store catalog is asked first, while the public databases are asked alongside it.
  const store = storeCatalog(isbn13(n), settings.profile).catch(() => null);
  const notes = [];
  let answered = 0, googleBlocked = false;
  for (const [name, get] of SOURCES) {
    try {
      const r = await get(n, key);
      answered++;
      if (!r || !r.title) continue;
      if (!out.title) { out.title = r.title; out.author = r.author; out.source = name.replace(' search', ''); }
      if (!out.author) out.author = r.author;
      if (!out.image) out.image = r.image;
      if (out.title && out.image) break;
    } catch (e) {
      if (name === 'Google Books' && (e.http === 429 || e.http === 403 || e.http === 400)) {
        googleBlocked = true;
        notes.push(key ? 'Google Books refused your key: ' + e.message.replace(/\.+$/, '') : 'Google Books’ shared free quota is used up for today');
      } else notes.push(`${name} ${e.message}`);
      if (!e.net) answered++;
    }
  }
  const mine = await store;
  if (mine) return { ...out, ...mine, image: mine.image || out.image, author: mine.author || out.author, source: 'your store catalog' };
  if (out.title) return out;
  if (!answered) throw fail('Could not reach the book databases (' + notes.join('; ') + '). Check this computer’s internet connection or firewall. This lookup does not use the Anthropic key.', 502, 'ISBN_NET');
  throw fail(`Neither your store catalog nor Open Library has ISBN ${n}` + (googleBlocked ? (key ? ', and ' + notes.find(x => x.startsWith('Google')) + '.' : ', and Google Books could not be asked: add a free Google key in Settings to search it too.') : ', and neither does Google Books.') + ' New and small-press titles are often missing: fill the fields in by hand.', 404);
}

// Used by the Test button in Settings.
export async function testGoogleKey() {
  const key = googleKey(await getSettings());
  if (!key) throw fail('No Google key is saved yet.', 400, 'NO_KEY');
  try {
    const j = await getJSON('https://www.googleapis.com/books/v1/volumes?q=isbn:9780593548981&maxResults=1&country=US&key=' + encodeURIComponent(key));
    return { ok: true, message: j.items?.length ? `Works. Google Books found “${j.items[0].volumeInfo?.title}”.` : 'The key was accepted, but Google returned no books for the test ISBN.' };
  } catch (e) {
    const hint = e.http === 403 ? ' In Google Cloud, open APIs & Services, enable “Books API” for the project this key belongs to, and check the key’s restrictions.' : e.http === 400 ? ' Check that the whole key was pasted.' : '';
    throw fail('Google did not accept the key: ' + e.message.replace(/\.+$/, '') + '.' + hint, 400, 'BAD_KEY');
  }
}
