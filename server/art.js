// Public-domain art from The Metropolitan Museum of Art's open collection.
// No key and no AI. Only works the museum marks as public domain are shown,
// and the search stays in Drawings and Prints: engravings, woodcuts and
// etchings are pure black line, which prints cleanly on any printer.
import { safeFetch } from './netguard.js';
import { VERSION } from './update.js';
const UA = { 'user-agent': `FlyerBuilder/${VERSION} (local desktop app for a bookstore newsletter)`, accept: 'application/json' };
const API = 'https://collectionapi.metmuseum.org/public/collection';
const get = async url => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('error ' + r.status); return r.json(); };
const fail = why => Object.assign(new Error('Could not reach the museum’s collection (' + why + '). Check this computer’s internet connection and try again.'), { status: 502, code: 'ART' });

export function artItem(o) {
  if (!o || !o.isPublicDomain || !o.primaryImageSmall || !/^https:\/\/images\.metmuseum\.org\//.test(o.primaryImage || '')) return null;
  const who = String(o.artistDisplayName || '').trim(), when = String(o.objectDate || '').trim(), title = String(o.title || 'Untitled').trim();
  return { id: o.objectID, title, artist: who, date: when, medium: String(o.medium || ''), thumb: o.primaryImageSmall, image: o.primaryImage, page: o.objectURL || '',
    credit: [who, title + (when ? ', ' + when : '')].filter(Boolean).join(', ') + '. The Metropolitan Museum of Art, public domain.' };
}
export async function searchArt(q, { all = false, offset = 0 } = {}) {
  q = String(q || '').trim().slice(0, 80);
  if (q.length < 2) throw Object.assign(new Error('Type what the picture should show, such as “skeleton”, “raven” or “graveyard”.'), { status: 400 });
  let found;
  try { found = await get(`${API}/v1.1/search?hasImages=true&isPublicDomain=true${all ? '' : '&departmentId=9'}&q=${encodeURIComponent(q)}&limit=18&offset=${Number(offset) || 0}`); } catch (e) { throw fail(e.message); }
  const ids = (found.objectIDs || []).slice(0, 18), items = [];
  for (let i = 0; i < ids.length; i += 6) {
    const got = await Promise.all(ids.slice(i, i + 6).map(id => get(`${API}/v1/objects/${id}`).catch(() => null)));
    for (const o of got) { const it = artItem(o); if (it) items.push(it); }
  }
  return { total: found.total || 0, items, next: (Number(offset) || 0) + ids.length };
}
// The picture itself, handed to the editor from this computer so it can be shrunk and stored with the issue.
export async function artImage(url) {
  if (!/^https:\/\/images\.metmuseum\.org\/[\w./%-]+\.(jpe?g|png)$/i.test(String(url))) throw Object.assign(new Error('Not a museum picture.'), { status: 400 });
  let r;
  try { r = await safeFetch(url, { headers: { 'user-agent': UA['user-agent'] }, signal: AbortSignal.timeout(30000) }); } catch (e) { throw fail(e.message); }
  if (!r.ok) throw fail('error ' + r.status);
  const type = r.headers.get('content-type') || 'image/jpeg';
  if (!/^image\/(jpeg|png)/.test(type)) throw fail('not a picture');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 40e6) throw Object.assign(new Error('That picture is too large to use.'), { status: 413 });
  return { buf, type };
}
