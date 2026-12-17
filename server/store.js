import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { getBackend } from './backend.js';
import { normalizeDoc, starterDoc, blankDoc, syncProfile, nextIssue } from '../shared/blocks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Issues, pictures and keys live outside the app folder, so replacing the app
// with a newer copy never touches them. A "data" folder left inside the app
// folder by an older version is copied across once.
function pickData() {
  if (process.env.FLYER_DATA) return path.resolve(process.env.FLYER_DATA);
  // A host that sets aside a folder for an app's own files names it DATA_DIR.
  if (process.env.DATA_DIR) return path.resolve(process.env.DATA_DIR, 'flyer-builder');
  const home = path.join(os.homedir(), 'FlyerBuilderData'), local = path.join(ROOT, 'data');
  const hasIssues = dir => { try { return fssync.readdirSync(path.join(dir, 'issues')).some(n => n.endsWith('.json')); } catch { return false; } };
  if (!hasIssues(home) && hasIssues(local)) {
    try { fssync.cpSync(local, home, { recursive: true }); console.log(`  Copied your issues from ${local} to ${home}`); } catch { return local; }
  }
  return home;
}
export const DATA = pickData();
export const ASSETS = path.join(DATA, 'assets');
const ISSUES = path.join(DATA, 'issues');
const SETTINGS = path.join(DATA, 'settings.json');
const LOG = path.join(DATA, 'log.json');
const INTERVIEWS = path.join(DATA, 'interviews');
const HISTORY = path.join(DATA, 'history');

for (const d of [DATA, ASSETS, ISSUES, INTERVIEWS, HISTORY]) fssync.mkdirSync(d, { recursive: true });

// The placeholder name used before the flyer was named. Issues and settings still carrying it are renamed on load.
const OLD_NAMES = ['The Dead Letter', 'The Fearful Flyer'];
const OLD_TAGLINES = ['Horror † Thriller † True Crime', 'All the Dread That’s Fit to Print', 'Made in Philadelphia by Humans. No A.I.', 'F*@$ A.I.'];
const TAGLINE = 'Made in Philadelphia by Humans — F*@$ A.I.';
export const DEFAULT_SETTINGS = {
  apiKey: '',
  googleKey: '',
  model: 'claude-sonnet-5-5',
  profile: {
    store: 'Thrillerdelphia',
    about: 'An independent horror, thriller and true crime bookstore in Philadelphia.',
    address: '4203 Main St, Philadelphia PA 19127',
    hours: 'Sun 11–7, Mon closed, Tue–Thu 1–7, Fri–Sat 11–7',
    url: 'thrillerdelphia.com',
    eventsUrl: 'https://www.thrillerdelphia.com/events',
    reviewUrl: 'https://maps.app.goo.gl/mAWaz2jXWm1Ncm9V9',
    club: 'A sticker when you sign up. First crack at event tickets. Entry in the members-only ARC raffle.',
    flyerName: 'The Thrillerdelphia Times',
    voice: 'Confident, dry, darkly funny, direct. Plain words and short sentences. Never hype, never apologetic, never trying to prove anything. No spooky-season clichés.',
    updateUrl: '',
    // Words the proofreader should accept, and what the printer test sheet showed.
    dictionary: '', printer: 'Epson WorkForce Pro WF-7840', qrDots: 7, heavyOk: 'untested', edgeQr: 'untested',
    // A print run, for the ink estimate: copies, and the black cartridge's price and rated pages.
    copies: 150, inkPrice: 47.99, inkYield: 1100,
    // Off: AI researches, checks and asks questions, and never drafts or rewrites copy.
    aiWrites: false,
    musicTags: 'horror punk, dark ambient, darkwave, gothic rock, horror synth, doom metal, deathrock',
    submitUrl: '',
    authors: 'Stephen King, Paul Tremblay, Grady Hendrix, Stephen Graham Jones, Tananarive Due, Joe Hill, T. Kingfisher, Silvia Moreno-Garcia'
  }
};

async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJSON(file, value) {
  const tmp = file + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 1));
  await fs.rename(tmp, file);
}

// In the desktop program keys are encrypted with the Windows account's own
// protection (DPAPI) before they touch the disk, so the file is useless if
// copied to another computer or read by another user.
// On the hosted site they are encrypted with the server's own secret (auth.js).
let vault = null;
export const setVault = v => { vault = v; };
const secret = () => getBackend()?.secret || vault;
const seal = async v => { const s = secret(); return v && s ? { enc: await s.enc(v) } : v; };
const unseal = async v => { if (v && typeof v === 'object') { try { return (await secret()?.dec(v.enc)) || ''; } catch { return ''; } } return typeof v === 'string' ? v : ''; };
export async function getSettings() {
  const s = await readJSON(SETTINGS, {});
  const plain = ['apiKey', 'googleKey'].some(k => typeof s[k] === 'string' && s[k]);
  s.apiKey = await unseal(s.apiKey); s.googleKey = await unseal(s.googleKey); s.mailPass = await unseal(s.mailPass);
  if (plain && secret()) await writeJSON(SETTINGS, { ...s, apiKey: await seal(s.apiKey), googleKey: await seal(s.googleKey) }).catch(() => {});
  if (OLD_NAMES.includes(s.profile?.flyerName)) s.profile.flyerName = DEFAULT_SETTINGS.profile.flyerName;
  return { ...DEFAULT_SETTINGS, ...s, profile: { ...DEFAULT_SETTINGS.profile, ...(s.profile || {}) } };
}
export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = {
    apiKey: typeof patch.apiKey === 'string' && patch.apiKey.trim() ? patch.apiKey.trim() : cur.apiKey,
    googleKey: typeof patch.googleKey === 'string' && patch.googleKey.trim() ? patch.googleKey.trim() : cur.googleKey,
    model: typeof patch.model === 'string' && patch.model.trim() ? patch.model.trim() : cur.model,
    profile: { ...cur.profile, ...(patch.profile || {}) },
    mail: cur.mail || {}, mailPass: typeof patch.mailPass === 'string' && patch.mailPass ? patch.mailPass : cur.mailPass || ''
  };
  if (patch.mail && typeof patch.mail === 'object') {
    const t = (v, n) => String(v ?? '').trim().slice(0, n);
    next.mail = { host: t(patch.mail.host, 120).toLowerCase(), port: [465, 587, 2525].includes(Number(patch.mail.port)) ? Number(patch.mail.port) : 465, user: t(patch.mail.user, 120), from: t(patch.mail.from, 120).toLowerCase() };
  }
  if (patch.clearMail) { next.mail = {}; next.mailPass = ''; }
  if (patch.clearKey) next.apiKey = '';
  if (patch.clearGoogleKey) next.googleKey = '';
  await writeJSON(SETTINGS, { ...next, apiKey: await seal(next.apiKey), googleKey: await seal(next.googleKey), mailPass: await seal(next.mailPass) });
  // Keys live in this file: keep it readable by this user only (no effect on Windows).
  await fs.chmod(SETTINGS, 0o600).catch(() => {});
  return next;
}
export function googleKey(settings) {
  return process.env.GOOGLE_API_KEY || settings.googleKey || '';
}
export function apiKey(settings) {
  return process.env.ANTHROPIC_API_KEY || settings.apiKey || '';
}
export function publicSettings(s) {
  return { model: s.model, profile: s.profile, hasKey: !!apiKey(s), keyFromEnv: !!process.env.ANTHROPIC_API_KEY,
    hasGoogleKey: !!googleKey(s), googleFromEnv: !!process.env.GOOGLE_API_KEY,
    mail: { ...(s.mail || {}), hasPass: !!s.mailPass, ready: !!(s.mail?.host && s.mail?.from && s.mailPass) } };
}

const safeId = id => /^[a-z0-9-]{3,40}$/.test(String(id)) ? String(id) : null;
const fileOf = id => path.join(ISSUES, id + '.json');

// A changed store profile is carried into every saved issue (except the one
// open in the editor, which the editor updates itself so it can be undone).
export async function syncIssues(was, now, skipId) {
  for (const n of (await fs.readdir(ISSUES)).filter(x => x.endsWith('.json'))) {
    const file = path.join(ISSUES, n);
    const doc = await readJSON(file, null);
    if (!doc || doc.id === skipId || !doc.meta || !Array.isArray(doc.blocks)) continue;
    const next = syncProfile(doc, was, now);
    if (next !== doc) await writeJSON(file, next);
  }
}
export async function listIssues() {
  const names = (await fs.readdir(ISSUES)).filter(n => n.endsWith('.json'));
  const out = [];
  for (const n of names) {
    const d = await readJSON(path.join(ISSUES, n), null);
    if (d) out.push({ id: d.id, name: d.meta?.name || '', issue: d.meta?.issue || '', date: d.meta?.date || '', updatedAt: d.updatedAt || 0, editedBy: d.editedBy || '' });
  }
  // Newest issue number first, so the list does not reshuffle every time someone saves.
  return out.sort((a, b) => (parseInt(b.issue, 10) || 0) - (parseInt(a.issue, 10) || 0) || b.updatedAt - a.updatedAt);
}
export async function getIssue(id) {
  id = safeId(id);
  const doc = id ? await readJSON(fileOf(id), null) : null;
  if (OLD_NAMES.includes(doc?.meta?.name)) doc.meta.name = DEFAULT_SETTINGS.profile.flyerName;
  if (OLD_TAGLINES.includes(doc?.meta?.tagline)) doc.meta.tagline = TAGLINE;
  // Issues written by an older version, or edited by hand, get every field the editor expects.
  if (doc && Array.isArray(doc.blocks)) return { ...normalizeDoc(doc, (await getSettings()).profile), id: doc.id, updatedAt: doc.updatedAt || 0 };
  return doc;
}
/* ---------- earlier versions: kept automatically ---------- */
// Before an issue is overwritten, the version on disk is copied aside, at most
// once every quarter of an hour, and the newest forty are kept. A deleted
// issue is moved aside too, not destroyed.
const KEEP = 40, EVERY = 15 * 60 * 1000;
const lastSnap = new Map();
const histDir = id => path.join(HISTORY, id);
const byTime = (a, b) => parseInt(a, 10) - parseInt(b, 10);
async function snapshot(id, force = false) {
  const now = Date.now();
  if (!force && now - (lastSnap.get(id) || 0) < EVERY) return;
  const cur = await readJSON(fileOf(id), null);
  if (!cur || !Array.isArray(cur.blocks)) return;
  lastSnap.set(id, now);
  await fs.mkdir(histDir(id), { recursive: true });
  const names = (await fs.readdir(histDir(id))).filter(n => /^\d+\.json$/.test(n)).sort(byTime);
  // Nothing changed since the last copy: no need for another.
  if (names.length) { const prev = await readJSON(path.join(histDir(id), names[names.length - 1]), null); if (prev && JSON.stringify(prev.blocks) === JSON.stringify(cur.blocks) && JSON.stringify(prev.meta) === JSON.stringify(cur.meta)) return; }
  const last = names.length ? parseInt(names[names.length - 1], 10) : 0;
  await writeJSON(path.join(histDir(id), Math.max(cur.updatedAt || now, last + 1) + '.json'), cur);
  for (const n of names.slice(0, Math.max(0, names.length + 1 - KEEP))) await fs.rm(path.join(histDir(id), n), { force: true });
}
const countWords = doc => (doc.blocks || []).reduce((n, b) => n + ['body', 'items', 'text'].reduce((m, f) => m + (typeof b[f] === 'string' ? b[f].split(/\s+/).filter(Boolean).length : 0), 0), 0);
export async function listHistory(id) {
  id = safeId(id); if (!id) return [];
  let names = []; try { names = (await fs.readdir(histDir(id))).filter(n => /^\d+\.json$/.test(n)).sort(byTime).reverse(); } catch { return []; }
  const out = [];
  for (const n of names) { const d = await readJSON(path.join(histDir(id), n), null); if (d) out.push({ at: Number(n.slice(0, -5)), words: countWords(d), blocks: d.blocks.filter(b => b.type !== 'break').length, headline: d.blocks.find(b => b.type === 'feature')?.headline || '' }); }
  return out;
}
export async function restoreHistory(id, at) {
  id = safeId(id);
  const old = id && /^\d+$/.test(String(at)) ? await readJSON(path.join(histDir(id), at + '.json'), null) : null;
  if (!old) throw Object.assign(new Error('That earlier version is no longer kept.'), { status: 404 });
  await snapshot(id, true);                     // the version being replaced is kept too
  return saveIssue(id, old);
}
export async function listDeleted() {
  let names = []; try { names = (await fs.readdir(path.join(HISTORY, '_deleted'))).filter(n => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) { const d = await readJSON(path.join(HISTORY, '_deleted', n), null); if (d?.id) out.push({ id: d.id, name: d.meta?.name || '', issue: d.meta?.issue || '', date: d.meta?.date || '', deletedAt: d.deletedAt || 0 }); }
  return out.sort((a, b) => b.deletedAt - a.deletedAt);
}
export async function restoreDeleted(id) {
  id = safeId(id);
  const file = id ? path.join(HISTORY, '_deleted', id + '.json') : '';
  const d = file ? await readJSON(file, null) : null;
  if (!d) throw Object.assign(new Error('That issue is no longer kept.'), { status: 404 });
  delete d.deletedAt;
  const saved = await saveIssue(id, d);
  await fs.rm(file, { force: true });
  return saved;
}

export async function saveIssue(id, doc, who) {
  id = safeId(id);
  if (!id) throw Object.assign(new Error('Bad issue id'), { status: 400 });
  // Two people in one issue: the second save is refused unless it was made from the version now on disk, or says to go ahead anyway.
  if (who?.base !== undefined && !who.force) {
    const cur = await readJSON(fileOf(id), null);
    if (cur && cur.updatedAt && Number(who.base) !== cur.updatedAt) throw Object.assign(new Error(`${cur.editedBy || 'Someone else'} saved this issue after you opened it.`), { status: 409, code: 'CONFLICT', by: cur.editedBy || '', updatedAt: cur.updatedAt });
  }
  await snapshot(id).catch(() => {});
  const s = await getSettings();
  const clean = { ...normalizeDoc(doc, s.profile), id, updatedAt: Date.now() };
  if (who?.name) clean.editedBy = who.name; else if (doc.editedBy) clean.editedBy = String(doc.editedBy).slice(0, 40);
  await writeJSON(fileOf(id), clean);
  return clean;
}
export async function createIssue(kind, fromId) {
  const s = await getSettings();
  const id = 'issue-' + Date.now().toString(36);
  let doc, notes = [];
  if (fromId) {
    const src = await getIssue(fromId);
    if (!src) throw Object.assign(new Error('Issue not found'), { status: 404 });
    // The next issue keeps the shape of the last one and clears what was only true last month.
    const highest = Math.max(0, ...(await listIssues()).map(i => parseInt(i.issue, 10) || 0));
    const made = kind === 'next' ? nextIssue(src, new Date(), highest) : null;
    doc = made ? made.doc : { ...src };
    notes = made ? made.notes : [];
  } else {
    doc = kind === 'blank' ? blankDoc(s.profile) : starterDoc(s.profile);
    const all = await listIssues();
    const max = Math.max(0, ...all.map(i => parseInt(i.issue, 10) || 0));
    doc.meta.issue = String(max + 1);
  }
  return { ...(await saveIssue(id, doc)), rolled: notes };
}
export async function deleteIssue(id) {
  id = safeId(id);
  if (!id) return;
  // Moved aside, not destroyed: it can be brought back from Earlier versions.
  const cur = await readJSON(fileOf(id), null);
  if (cur) { await fs.mkdir(path.join(HISTORY, '_deleted'), { recursive: true }); await writeJSON(path.join(HISTORY, '_deleted', id + '.json'), { ...cur, deletedAt: Date.now() }); }
  await fs.rm(fileOf(id), { force: true }); await fs.rm(path.join(INTERVIEWS, id + '.json'), { force: true });
}

export async function saveAssetBuffer(buf, ext) {
  const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
  await fs.writeFile(path.join(ASSETS, name), buf);
  return '/assets-user/' + name;
}
export async function saveAsset(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw Object.assign(new Error('Not an image'), { status: 400 });
  const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  await fs.writeFile(path.join(ASSETS, name), Buffer.from(m[2], 'base64'));
  return '/assets-user/' + name;
}

/* ---------- store log: notes kept through the month ---------- */
export async function getLog() {
  const l = await readJSON(LOG, []);
  return Array.isArray(l) ? l : [];
}
export async function addLog({ text, image }) {
  const t = String(text || '').trim().slice(0, 2000);
  const img = /^\/assets-user\/[\w.-]+$/.test(String(image || '')) ? image : '';
  if (!t && !img) throw Object.assign(new Error('Write a note or add a picture first.'), { status: 400 });
  const entry = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), text: t, image: img, usedIn: '' };
  await writeJSON(LOG, [entry, ...(await getLog())]);
  return entry;
}
export async function updateLog(ids, patch) {
  const set = new Set([].concat(ids));
  const log = (await getLog()).map(e => set.has(e.id) ? { ...e, usedIn: typeof patch.usedIn === 'string' ? patch.usedIn.slice(0, 40) : e.usedIn } : e);
  await writeJSON(LOG, log);
  return log;
}
export async function removeLog(id) {
  const log = (await getLog()).filter(e => e.id !== id);
  await writeJSON(LOG, log);
  return log;
}

/* ---------- interview transcripts, one per issue ---------- */
export async function getInterview(id) {
  id = safeId(id);
  return id ? readJSON(path.join(INTERVIEWS, id + '.json'), null) : null;
}
export async function saveInterview(id, data) {
  id = safeId(id);
  if (!id) throw Object.assign(new Error('Bad issue id'), { status: 400 });
  await writeJSON(path.join(INTERVIEWS, id + '.json'), data || {});
}
