// "Watch and listen" pulls. No AI and no key: two free public catalogs.
//   Films: the Internet Archive's feature-film collection (archive.org).
//   Music: MusicBrainz, the open music encyclopedia (musicbrainz.org).
// Both are edited by volunteers, so the app says to check before printing.
import { getSettings } from './store.js';
import { VERSION } from './update.js';

const UA = { 'user-agent': `FlyerBuilder/${VERSION} (local desktop app for a bookstore newsletter)`, accept: 'application/json' };
const norm = s => String(s || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, '');
function seeded(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}
const tidyTitle = t => String(t || '').replace(/\s+/g, ' ').replace(/\s*\(\s*/g, ' (').replace(/\s*\)/g, ')').replace(/^(.*?)\s*,\s*(The|A|An)$/i, '$2 $1').replace(/\s*[-–]\s*(uncut|full movie|hd|restored).*$/i, '').trim();

// Films old enough that a copy in the Archive's feature-film collection is
// almost certainly there legitimately. Later films in that collection are
// often someone's upload of a film still in copyright, so they are left out.
const FILM_CUTOFF = 1968;
export function pickFilms(docs, { seed = '', count = 5, skip = [] } = {}) {
  const key = t => norm(String(t).replace(/\*/g, '').replace(/\(.*?\)/g, '')) || norm(t);
  const seen = new Set(skip.map(key)), pool = [];
  for (const d of docs || []) {
    const year = Number(d.year), title = tidyTitle(d.title);
    if (!title || !year || year > FILM_CUTOFF || year < 1895) continue;
    if (/rarbg|1080p|720p|blu-?ray|y-2-mate|x264|webrip|dvdrip/i.test(d.identifier + ' ' + d.title)) continue;
    const k = key(title);
    if (seen.has(k)) continue;
    seen.add(k);
    pool.push({ title, year, id: String(d.identifier), url: 'https://archive.org/details/' + encodeURIComponent(d.identifier) });
  }
  // A different handful each issue: shuffled by the issue number, well-loved titles first in line.
  const rand = seeded(seed), top = pool.slice(0, 60).map((f, i) => ({ f, k: rand() + i / 200 })).sort((a, b) => a.k - b.k).map(x => x.f);
  return top.slice(0, count).sort((a, b) => a.year - b.year);
}
export async function freeFilms({ seed = '', skip = [] } = {}) {
  const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent('collection:feature_films AND subject:horror') +
    '&fl[]=identifier&fl[]=title&fl[]=year&fl[]=downloads&sort[]=' + encodeURIComponent('downloads desc') + '&rows=150&output=json';
  let j;
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('error ' + r.status);
    j = await r.json();
  } catch (e) { throw Object.assign(new Error('Could not reach the Internet Archive (' + e.message + '). Check this computer’s internet connection and try again.'), { status: 502, code: 'FILMS' }); }
  const films = pickFilms(j?.response?.docs, { seed, skip });
  if (!films.length) throw Object.assign(new Error('The Internet Archive answered, but listed no films that could be used.'), { status: 502, code: 'FILMS' });
  return { films, lines: films.map(f => `*${f.title}* | ${f.year} | Free at archive.org | `).join('\n'), url: films[0].url, urlLabel: 'Scan to watch ' + films[0].title.replace(/\s*\(.*\)$/, ''), source: 'archive.org' };
}

export const tagList = text => [...new Set(String(text || '').split(/[,;\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
const day = d => d.toISOString().slice(0, 10);
const short = iso => { const d = new Date(iso + 'T12:00:00Z'); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); };
export function pickMusic(groups, { tags = [], today = new Date(), count = 6 } = {}) {
  const seen = new Set(), out = [], now = day(today);
  for (const g of groups || []) {
    const date = String(g['first-release-date'] || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !g.title) continue;                       // a year alone is not a release date
    if ((g['secondary-types'] || []).some(t => /live|compilation|remix|demo|dj-mix/i.test(t))) continue;
    const artist = (g['artist-credit'] || []).map(a => (a.name || a.artist?.name || '') + (a.joinphrase || '')).join('').trim();
    if (!artist || /^various artists$/i.test(artist)) continue;
    const k = norm(artist) + '|' + norm(g.title); if (seen.has(k)) continue; seen.add(k);
    const mine = (g.tags || []).map(t => t.name).filter(t => tags.includes(String(t).toLowerCase()));
    out.push({ artist, title: g.title, date, upcoming: date > now, tag: mine[0] || (g.tags || [])[0]?.name || '', url: 'https://musicbrainz.org/release-group/' + g.id });
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  return out.slice(0, count);
}
export async function newMusic({ today = new Date() } = {}) {
  const { profile } = await getSettings();
  const tags = tagList(profile.musicTags);
  if (!tags.length) throw Object.assign(new Error('No music styles are set. Add some in Settings under “Music styles to follow”.'), { status: 400, code: 'MUSIC' });
  const from = new Date(today - 45 * 864e5), to = new Date(+today + 45 * 864e5);
  const q = `tag:(${tags.map(t => '"' + t.replace(/"/g, '') + '"').join(' OR ')}) AND firstreleasedate:[${day(from)} TO ${day(to)}] AND primarytype:album`;
  let j;
  try {
    const r = await fetch('https://musicbrainz.org/ws/2/release-group?query=' + encodeURIComponent(q) + '&limit=50&fmt=json', { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('error ' + r.status);
    j = await r.json();
  } catch (e) { throw Object.assign(new Error('Could not reach MusicBrainz (' + e.message + '). Check this computer’s internet connection and try again.'), { status: 502, code: 'MUSIC' }); }
  const albums = pickMusic(j['release-groups'], { tags, today });
  if (!albums.length) throw Object.assign(new Error('MusicBrainz lists no new albums in those styles for the last six weeks or the next six. Try adding styles in Settings.'), { status: 404, code: 'MUSIC' });
  return { albums, lines: albums.map(a => `${a.artist} | *${a.title}* | ${a.upcoming ? 'Out ' : ''}${short(a.date)} | ${a.tag}`).join('\n'), source: 'musicbrainz.org' };
}
