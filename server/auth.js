// Accounts for the hosted site. One owner, any number of writers.
// Passwords are never stored: only a salted scrypt hash. Sessions are random
// tokens kept in an HttpOnly cookie; the server keeps only their SHA-256.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA } from './store.js';

const scrypt = promisify(crypto.scrypt);
const USERS = path.join(DATA, 'users.json');
const SESSIONS = path.join(DATA, 'sessions.json');
const DAY = 86400e3, SESSION_DAYS = 30, INVITE_DAYS = 7;
export const COOKIE = 'fb_sid';
// The page renderer on this machine reads issues with this key. It changes on every start and never leaves the process.
export const RENDER_KEY = crypto.randomBytes(32).toString('hex');

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const read = async (file, fb) => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fb; } };
let chain = Promise.resolve();
// One writer at a time, written whole and swapped in, so a crash cannot leave half a file.
const write = (file, data) => chain = chain.catch(() => {}).then(async () => {
  const tmp = file + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  await fs.rename(tmp, file);
});

export const cleanName = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
const NAME = /^[a-z0-9][a-z0-9 ._-]{1,30}$/;
function checkName(name) { if (!NAME.test(name)) throw fail(400, 'A name is 2 to 31 letters, numbers, spaces, dots or dashes.'); }
function checkPassword(p) {
  if (typeof p !== 'string' || p.length < 10) throw fail(400, 'A password needs at least 10 characters.');
  if (p.length > 200) throw fail(400, 'That password is too long.');
}
async function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  const key = await scrypt(password.normalize('NFKC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 32768 * 8 * 2 });
  return { salt, hash: key.toString('hex') };
}
async function matches(user, password) {
  // Always do the work, even for a name that does not exist, so timing says nothing.
  const got = await hash(String(password || ''), user?.salt || '00'.repeat(16));
  const want = Buffer.from(user?.hash || '00'.repeat(64), 'hex'), have = Buffer.from(got.hash, 'hex');
  return !!user?.hash && want.length === have.length && crypto.timingSafeEqual(want, have);
}

const getUsers = () => read(USERS, []);
const pub = u => ({ id: u.id, name: u.name, role: u.role, pending: !u.hash, createdAt: u.createdAt });
export const listUsers = async () => (await getUsers()).map(pub);
export const hasOwner = async () => (await getUsers()).some(u => u.role === 'owner' && u.hash);

// First run. For the first half hour after the site is first started, whoever opens it makes the owner
// account: no code to hunt for. A brand-new address is not known to anyone else in that time. After the
// half hour (or always, if SETUP_CODE is set) a code is needed: the one set, or one printed in the server log.
const OPEN_FOR = 30 * 60e3, FIRST = path.join(DATA, 'first-start.json');
let setupCode = '', firstAt = 0;
async function firstStart() {
  if (!firstAt) {
    firstAt = (await read(FIRST, {})).at || 0;
    if (!firstAt) { firstAt = Date.now(); await write(FIRST, { at: firstAt }); }
  }
  return firstAt;
}
// '' = an owner exists; 'open' = anyone may set up right now; 'code' = a code is needed.
export async function setupState() {
  if (await hasOwner()) return '';
  if (!process.env.SETUP_CODE && Date.now() - await firstStart() < OPEN_FOR) return 'open';
  return 'code';
}
export async function setupNeeded() {
  if (await hasOwner()) return '';
  if (!setupCode) setupCode = process.env.SETUP_CODE || crypto.randomBytes(9).toString('base64url');
  return setupCode;
}
export async function createOwner({ code, name, password }) {
  const state = await setupState();
  if (!state) throw fail(409, 'This site already has an owner.');
  if (state === 'code') {
    const a = Buffer.from(sha(code)), b = Buffer.from(sha(await setupNeeded()));
    if (!crypto.timingSafeEqual(a, b)) throw fail(403, 'That setup code is not right. It is printed in the server log when the site starts.');
  }
  name = cleanName(name); checkName(name); checkPassword(password);
  if (await hasOwner()) throw fail(409, 'This site already has an owner.');
  const user = { id: 'u-' + crypto.randomBytes(6).toString('hex'), name, role: 'owner', createdAt: Date.now(), ...(await hash(password)) };
  await write(USERS, [user]);
  setupCode = '';
  return pub(user);
}

/* ---------- sessions ---------- */
let sessions = null;
async function loadSessions() {
  if (!sessions) {
    const now = Date.now();
    sessions = new Map(Object.entries(await read(SESSIONS, {})).filter(([, s]) => s.exp > now));
  }
  return sessions;
}
const saveSessions = () => write(SESSIONS, Object.fromEntries(sessions));
async function startSession(user) {
  const t = token();
  (await loadSessions()).set(sha(t), { uid: user.id, exp: Date.now() + SESSION_DAYS * DAY });
  await saveSessions();
  return t;
}
export async function sessionUser(t) {
  if (!t) return null;
  const s = (await loadSessions()).get(sha(t));
  if (!s || s.exp < Date.now()) return null;
  const u = (await getUsers()).find(x => x.id === s.uid && x.hash);
  return u ? pub(u) : null;
}
export async function logout(t) {
  if (t && (await loadSessions()).delete(sha(t))) await saveSessions();
}
async function dropSessions(uid) {
  const m = await loadSessions();
  for (const [k, s] of m) if (s.uid === uid) m.delete(k);
  await saveSessions();
}

/* ---------- signing in ---------- */
// Five wrong tries for a name from one address, or twenty from one address, and the door stays shut for fifteen minutes.
const tries = new Map();
const bump = key => { const now = Date.now(), t = tries.get(key); const n = t && t.until > now ? t.n + 1 : 1; tries.set(key, { n, until: now + 15 * 60e3 }); if (tries.size > 5000) for (const [k, v] of tries) if (v.until < now) tries.delete(k); };
const blocked = (key, max) => { const t = tries.get(key); return !!t && t.until > Date.now() && t.n >= max; };
export async function login({ name, password, ip }) {
  name = cleanName(name);
  const kn = ip + '|' + name, ki = ip + '|';
  if (blocked(kn, 5) || blocked(ki, 20)) throw fail(429, 'Too many wrong tries. Wait fifteen minutes and try again.');
  const user = (await getUsers()).find(u => u.name === name);
  if (!(await matches(user, password))) { bump(kn); bump(ki); throw fail(401, 'That name and password do not match.'); }
  tries.delete(kn);
  return { token: await startSession(user), user: pub(user) };
}
export async function changePassword(uid, { current, next }) {
  const users = await getUsers(), u = users.find(x => x.id === uid);
  if (!u || !(await matches(u, current))) throw fail(403, 'The current password is not right.');
  checkPassword(next);
  Object.assign(u, await hash(next));
  await write(USERS, users);
  await dropSessions(uid);
  return { token: await startSession(u) };
}

/* ---------- writers ---------- */
// The owner adds a writer by name and hands them a link. The writer picks their own password; the owner never sees it.
function freshInvite(u) { const t = token(); u.invite = sha(t); u.inviteExp = Date.now() + INVITE_DAYS * DAY; delete u.hash; delete u.salt; return t; }
export async function addUser({ name }) {
  name = cleanName(name); checkName(name);
  const users = await getUsers();
  if (users.some(u => u.name === name)) throw fail(409, 'Someone already has that name.');
  if (users.length >= 50) throw fail(400, 'That is the most accounts this site holds.');
  const u = { id: 'u-' + crypto.randomBytes(6).toString('hex'), name, role: 'writer', createdAt: Date.now() };
  const t = freshInvite(u);
  users.push(u); await write(USERS, users);
  return { user: pub(u), invite: t };
}
export async function resetUser(id) {
  const users = await getUsers(), u = users.find(x => x.id === id);
  if (!u) throw fail(404, 'No such account.');
  if (u.role === 'owner') throw fail(400, 'Change your own password from Account instead.');
  const t = freshInvite(u);
  await write(USERS, users); await dropSessions(id);
  return { user: pub(u), invite: t };
}
export async function removeUser(id) {
  const users = await getUsers(), u = users.find(x => x.id === id);
  if (!u) throw fail(404, 'No such account.');
  if (u.role === 'owner') throw fail(400, 'The owner account cannot be removed.');
  await write(USERS, users.filter(x => x.id !== id)); await dropSessions(id);
}
const invited = (users, t) => { const h = sha(t || ''); return users.find(u => u.invite && u.invite === h && u.inviteExp > Date.now()); };
export async function inviteInfo(t) { const u = invited(await getUsers(), t); if (!u) throw fail(404, 'That link has been used or has run out. Ask for a new one.'); return { name: u.name }; }
export async function acceptInvite({ token: t, password }) {
  const users = await getUsers(), u = invited(users, t);
  if (!u) throw fail(404, 'That link has been used or has run out. Ask for a new one.');
  checkPassword(password);
  Object.assign(u, await hash(password)); delete u.invite; delete u.inviteExp;
  await write(USERS, users);
  return { token: await startSession(u), user: pub(u) };
}

/* ---------- keys at rest ---------- */
// API keys are encrypted before they are written. The secret comes from FLYER_SECRET, or from a file made on first start.
function secretKey() {
  if (process.env.FLYER_SECRET) return crypto.createHash('sha256').update(process.env.FLYER_SECRET).digest();
  const file = path.join(DATA, 'secret.key');
  try { return Buffer.from(fssync.readFileSync(file, 'utf8').trim(), 'hex'); } catch {}
  const k = crypto.randomBytes(32);
  fssync.writeFileSync(file, k.toString('hex'), { mode: 0o600 });
  return k;
}
let KEY = null;
export const vault = {
  enc(v) { KEY ||= secretKey(); const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const body = Buffer.concat([c.update(String(v), 'utf8'), c.final()]); return 'v1.' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); },
  dec(s) { KEY ||= secretKey(); const b = Buffer.from(String(s).replace(/^v1\./, ''), 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
};
