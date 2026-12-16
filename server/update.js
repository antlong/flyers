// Update check. The app only ever reports that a newer version exists and
// links to it; it never downloads or runs anything by itself.
// The address is either a GitHub repository ("owner/name"), whose latest
// release is read, or a web address of a small JSON file:
//   { "version": "8.2.0", "url": "https://…", "notes": "What changed" }
import fs from 'node:fs';
import { getSettings } from './store.js';

export const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const parts = v => String(v || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
export function newer(a, b) { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
const safeLink = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

let cache = null;
export async function checkUpdate() {
  const { profile } = await getSettings();
  const where = String(profile.updateUrl || '').trim();
  const base = { current: VERSION, checked: false, newer: false };
  if (!where) return { ...base, reason: 'No update address is set, so the app cannot check.' };
  if (cache && cache.where === where && Date.now() - cache.at < 6 * 3600 * 1000) return cache.out;
  const repo = /^[\w.-]+\/[\w.-]+$/.test(where) ? where : (/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)\/?$/.exec(where) || [])[1];
  const url = repo ? `https://api.github.com/repos/${repo}/releases/latest` : safeLink(where);
  if (!url) return { ...base, reason: 'The update address must be a GitHub repository (owner/name) or an https link.' };
  let out;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'FlyerBuilder/' + VERSION } });
    if (!r.ok) throw new Error('error ' + r.status);
    const j = await r.json();
    const latest = String(repo ? j.tag_name : j.version || '').replace(/^v/i, '');
    if (!/^\d+\.\d+/.test(latest)) throw new Error('no version there');
    out = { ...base, checked: true, latest, newer: newer(latest, VERSION), url: safeLink(repo ? j.html_url : j.url), notes: String((repo ? j.name : j.notes) || '').slice(0, 300) };
  } catch (e) { return { ...base, reason: 'Could not check for updates (' + e.message + ').' }; }
  cache = { where, at: Date.now(), out };
  return out;
}
