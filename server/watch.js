// Author watch: keeps an eye on the authors named in Settings and reports
// their newest and upcoming books. No AI and no key: it asks Open Library,
// a free public catalog. Results are kept on disk and refreshed once a day.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA, getSettings } from './store.js';

const FILE = path.join(DATA, 'watch.json');
const DAY = 24 * 3600 * 1000;
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const authorList = text => [...new Set(String(text || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean))].slice(0, 20);

async function read() { try { return JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { return { checkedAt: 0, firstSeen: {}, authors: [] }; } }

// Newest works that really are by this author (Open Library also returns
// books that merely mention the name), from last year onward.
export function pickBooks(docs, author, year = new Date().getFullYear()) {
  const me = norm(author), seen = new Set(), out = [];
  for (const d of docs || []) {
    if (!(d.author_name || []).some(a => norm(a) === me)) continue;
    if (!d.title || !(d.first_publish_year >= year - 1)) continue;
    const key = norm(d.title);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: d.title, year: d.first_publish_year, authors: (d.author_name || []).slice(0, 3).join(', '),
      isbn: (d.isbn || []).find(x => /^97[89]\d{10}$/.test(x)) || '', cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '' });
    if (out.length >= 4) break;
  }
  return out;
}

async function check(author) {
  const url = 'https://openlibrary.org/search.json?author=' + encodeURIComponent('"' + author + '"') + '&sort=new&language=eng&fields=title,author_name,first_publish_year,isbn,cover_i&limit=12';
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'FlyerBuilder/8 (local app)', accept: 'application/json' } });
  if (!r.ok) throw new Error('error ' + r.status);
  return pickBooks((await r.json()).docs, author);
}

let running = null;
export async function watch({ refresh = false } = {}) {
  const { profile } = await getSettings();
  const names = authorList(profile.authors);
  const saved = await read();
  const stale = Date.now() - (saved.checkedAt || 0) > DAY * 0.8 || names.join('|') !== (saved.authors || []).map(a => a.name).join('|');
  if (!refresh) return present(saved, names, stale);
  if (!running) running = (async () => {
    const firstSeen = { ...(saved.firstSeen || {}) };
    const authors = [], failed = [];
    for (let i = 0; i < names.length; i += 3) {
      await Promise.all(names.slice(i, i + 3).map(async name => {
        try {
          const books = await check(name);
          for (const b of books) { const k = norm(name) + '|' + norm(b.title); if (!firstSeen[k]) firstSeen[k] = Date.now(); }
          authors.push({ name, books });
        } catch (e) { failed.push(name); const old = (saved.authors || []).find(a => a.name === name); authors.push({ name, books: old ? old.books : [], failed: true }); }
      }));
    }
    authors.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
    const next = { checkedAt: failed.length === names.length && names.length ? saved.checkedAt || 0 : Date.now(), firstSeen, authors };
    await fs.writeFile(FILE, JSON.stringify(next));
    return { next, failed };
  })().finally(() => { running = null; });
  const { next, failed } = await running;
  if (names.length && failed.length === names.length) throw Object.assign(new Error('Could not reach Open Library to check your authors. Check this computer’s internet connection.'), { status: 502, code: 'WATCH' });
  return present(next, names, false);
}

function present(saved, names, stale) {
  const now = Date.now(), thisYear = new Date().getFullYear();
  const authors = names.map(name => {
    const a = (saved.authors || []).find(x => x.name === name);
    return { name, failed: !!a?.failed, books: (a?.books || []).map(b => ({ ...b, fresh: now - ((saved.firstSeen || {})[norm(name) + '|' + norm(b.title)] || 0) < 14 * DAY, upcoming: b.year > thisYear })) };
  });
  return { checkedAt: saved.checkedAt || 0, stale, authors, fresh: authors.reduce((n, a) => n + a.books.filter(b => b.fresh).length, 0) };
}
