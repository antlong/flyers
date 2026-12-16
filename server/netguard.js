// The site runs on a server now, so anything it fetches for a writer must be
// out on the public internet: never this machine, never the private network
// behind it, never a cloud provider's metadata address.
import dns from 'node:dns/promises';
import net from 'node:net';

let resolve = host => dns.lookup(host, { all: true });
export const setResolver = fn => { resolve = fn; };   // tests only
const bad = (msg = 'That address is not on the public internet.') => Object.assign(new Error(msg), { status: 400, code: 'WEB' });
export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('64:ff9b:');
}
export async function assertPublic(url) {
  let u; try { u = new URL(url); } catch { throw bad('That does not look like a web address.'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw bad();
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) { if (privateIp(host)) throw bad(); return u; }
  if (!host.includes('.') || /\.(local|localhost|internal|lan|home|corp)$/i.test(host)) throw bad();
  let found; try { found = await resolve(host); } catch { throw Object.assign(new Error('That site could not be found.'), { status: 502, code: 'WEB' }); }
  if (!found.length || found.some(a => privateIp(a.address))) throw bad();
  return u;
}
// fetch that checks every hop of a redirect, not only the first address.
export async function safeFetch(url, opts = {}) {
  let u = await assertPublic(url);
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(u, { ...opts, redirect: 'manual' });
    if (res.status < 300 || res.status >= 400 || !res.headers.get('location')) return res;
    u = await assertPublic(new URL(res.headers.get('location'), u).href);
  }
  throw Object.assign(new Error('That page redirects too many times.'), { status: 502, code: 'WEB' });
}
// A browser page that may load its own origin and the public internet, nothing else.
export async function guardPage(page, own = '') {
  await page.setRequestInterception(true);
  const seen = new Map();
  page.on('request', async r => {
    try {
      const url = r.url();
      if (/^(data|blob|about):/.test(url) || (own && url.startsWith(own + '/'))) return void r.continue();
      const host = new URL(url).host;
      if (!seen.has(host)) seen.set(host, assertPublic(url).then(() => true, () => false));
      (await seen.get(host)) ? r.continue() : r.abort('blockedbyclient');
    } catch { r.abort('blockedbyclient').catch(() => {}); }
  });
}
