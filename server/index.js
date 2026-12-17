import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import * as store from './store.js';
import * as ai from './ai.js';
import { extractArticle } from './extract.js';
import { storeEvents } from './events.js';
import * as books from './books.js';
import { watch } from './watch.js';
import { checkUpdate } from './update.js';
import { freeFilms, newMusic } from './culture.js';
import { imposeBooklet } from './impose.js';
import { proofDoc } from './lint.js';
import { searchArt, artImage } from './art.js';
import { BOOKLET } from '../shared/blocks.js';
import { findBrowser, renderPDF, renderPNGs, closeBrowser, setRenderKey } from './pdf.js';
import { cleanPDF } from './pdfclean.js';
import * as auth from './auth.js';
import { sendMail, inviteMail, mailReady } from './mail.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 4747;
// The site listens on this machine only and sits behind a web server (Caddy,
// nginx) that adds HTTPS. Set BIND=0.0.0.0 inside a container.
const HOST = process.env.BIND || '127.0.0.1';
const LOCAL = `http://127.0.0.1:${PORT}`;
// The address people type, e.g. https://times.example.com
// Some hosts (SiteGround's Node.js projects) hand the address over as SITE_URL; that is used when PUBLIC_URL is not set.
const SITE = (process.env.PUBLIC_URL || process.env.SITE_URL || '').trim();
const PUBLIC = (() => { try { return SITE ? new URL(/^https?:\/\//i.test(SITE) ? SITE : 'https://' + SITE) : null; } catch { console.error('PUBLIC_URL (or SITE_URL) is not a web address.'); process.exit(1); } })();
const SECURE = PUBLIC?.protocol === 'https:';
const ORIGIN = LOCAL;                 // what the page renderer on this machine opens

store.setVault(auth.vault);
setRenderKey(auth.RENDER_KEY);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');   // the web server in front tells us the visitor's address
// Requests must be addressed to this site and, when they change anything,
// must come from this site's own pages.
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, ...(PUBLIC ? [PUBLIC.host] : [])]);
const ORIGINS = new Set([LOCAL, `http://localhost:${PORT}`, ...(PUBLIC ? [PUBLIC.origin] : [])]);
app.use((req, res, next) => {
  if (!HOSTS.has(String(req.headers.host || '').toLowerCase())) return res.status(403).type('text').send('Forbidden');
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  if ((origin && !ORIGINS.has(origin)) || (site && !['same-origin', 'none'].includes(site) && req.path.startsWith('/api/'))) return res.status(403).type('text').send('Forbidden');
  if (!['GET', 'HEAD'].includes(req.method) && !origin && site !== 'same-origin') return res.status(403).type('text').send('Forbidden');
  if (!['GET', 'HEAD'].includes(req.method) && req.headers['content-type'] && !/^application\/json\b/i.test(req.headers['content-type'])) return res.status(415).type('text').send('Unsupported');
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    ...(SECURE ? { 'Strict-Transport-Security': 'max-age=15552000' } : {})
  });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '25mb' }));

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const notFound = () => Object.assign(new Error('Not found'), { status: 404 });


/* ---------- who is asking ---------- */
const cookieOf = (req, name) => { for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim()); } return ''; };
const setCookie = (res, token) => res.set('Set-Cookie', `${auth.COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 30 * 86400 : 0}${SECURE ? '; Secure' : ''}`);
const denied = (status, message, code) => Object.assign(new Error(message), { status, code });
const loopback = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'];

app.get('/api/auth/me', wrap(async (req, res) => {
  const user = await auth.sessionUser(cookieOf(req, auth.COOKIE));
  res.json({ user, setup: user ? '' : await auth.setupState() });
}));
app.post('/api/auth/setup', wrap(async (req, res) => {
  const user = await auth.createOwner(req.body || {});
  const { token } = await auth.login({ name: user.name, password: req.body.password, ip: req.ip });
  setCookie(res, token); res.json({ user });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const { token, user } = await auth.login({ name: req.body?.name, password: req.body?.password, ip: req.ip });
  setCookie(res, token); res.json({ user });
}));
app.post('/api/auth/logout', wrap(async (req, res) => { await auth.logout(cookieOf(req, auth.COOKIE)); setCookie(res, ''); res.json({ ok: true }); }));
app.get('/api/auth/invite/:token', wrap(async (req, res) => res.json(await auth.inviteInfo(req.params.token))));
app.post('/api/auth/invite', wrap(async (req, res) => {
  const { token, user } = await auth.acceptInvite(req.body || {});
  setCookie(res, token); res.json({ user });
}));

// Forgot password. The answer is the same whether or not the name exists, and the link goes only to the address on the account.
const asks = new Map();
app.post('/api/auth/forgot', wrap(async (req, res) => {
  const now = Date.now(), a = asks.get(req.ip);
  if (a && a.until > now && a.n >= 5) throw denied(429, 'Too many requests. Try again in an hour.');
  asks.set(req.ip, { n: a && a.until > now ? a.n + 1 : 1, until: a && a.until > now ? a.until : now + 3600e3 });
  const settings = await store.getSettings();
  const r = mailReady(settings) ? await auth.startReset(req.body?.who) : null;
  if (r) sendMail(settings, { to: r.user.email, ...inviteMail({ paper: settings.profile.flyerName, name: r.user.name, link: linkTo(req, r.token), reset: true }) }).catch(e => console.error('reset mail:', e.message));
  res.json({ ok: true, mail: mailReady(settings) });
}));
const linkTo = (req, t) => `${PUBLIC ? PUBLIC.origin : req.protocol + '://' + req.headers.host}/invite/${t}`;

// Everything below needs a signed-in person. The one exception is this machine's own page renderer, which may only read.
const OWNER_ONLY = [['PUT', /^\/api\/settings$/], ['POST', /^\/api\/keys\/test$/], ['POST', /^\/api\/mail\/test$/]];
const MANAGERS = [['DELETE', /^\/api\/issues\//], ['POST', /^\/api\/deleted\//], [null, /^\/api\/users\b/]];
const hit = (list, req, full) => list.some(([m, re]) => (!m || m === req.method) && re.test(full));
app.use(['/api', '/assets-user'], wrap(async (req, _res, next) => {
  const rk = cookieOf(req, 'fb_render');
  if (rk && rk === auth.RENDER_KEY && loopback(req)) {
    if (req.method !== 'GET' || !(req.baseUrl === '/assets-user' || /^\/issues\/[a-z0-9-]+$/.test(req.path))) throw denied(403, 'Not allowed.');
    req.user = { id: 'render', name: 'render', role: 'render' };
    return next();
  }
  const user = await auth.sessionUser(cookieOf(req, auth.COOKIE));
  if (!user) throw denied(401, 'Sign in to carry on.', 'SIGNIN');
  req.user = user;
  const full = req.baseUrl + req.path;
  if (user.role !== 'owner' && hit(OWNER_ONLY, req, full)) throw denied(403, 'Only the owner can do that.', 'OWNER');
  if (!auth.canManage(user) && hit(MANAGERS, req, full)) throw denied(403, 'Only the owner or an editor can do that.', 'OWNER');
  // A viewer reads and exports. Nothing else.
  if (user.role === 'viewer' && !['GET', 'HEAD'].includes(req.method) && !/^\/api\/auth\//.test(full)) throw denied(403, 'Your account can view and export, not change things.', 'VIEWER');
  next();
}));
app.post('/api/auth/password', wrap(async (req, res) => { const { token } = await auth.changePassword(req.user.id, req.body || {}); setCookie(res, token); res.json({ ok: true }); }));
app.post('/api/auth/email', wrap(async (req, res) => res.json({ user: await auth.setOwnEmail(req.user.id, req.body || {}) })));

// The team. A new person's link is always returned, and also emailed when asked and email is set up.
async function handOver(req, r, { send, reset }) {
  const link = linkTo(req, r.invite), settings = await store.getSettings();
  let sent = false, mailError = '';
  if (send && r.user.email) {
    try { await sendMail(settings, { to: r.user.email, ...inviteMail({ paper: settings.profile.flyerName, name: r.user.name, by: req.user.name, link, reset }) }); sent = true; }
    catch (e) { mailError = e.message; }
  }
  return { user: r.user, link, sent, mailError };
}
app.get('/api/users', wrap(async (_req, res) => res.json(await auth.listUsers())));
app.post('/api/users', wrap(async (req, res) => res.json(await handOver(req, await auth.addUser(req.body || {}), { send: req.body?.send !== false }))));
app.put('/api/users/:id', wrap(async (req, res) => res.json({ user: await auth.updateUser(req.params.id, req.body || {}, req.user) })));
app.post('/api/users/:id/invite', wrap(async (req, res) => res.json(await handOver(req, await auth.inviteLink(req.params.id), { send: req.body?.send === true }))));
app.post('/api/users/:id/reset', wrap(async (req, res) => res.json(await handOver(req, await auth.resetUser(req.params.id, req.user), { send: req.body?.send === true, reset: true }))));
app.delete('/api/users/:id', wrap(async (req, res) => { await auth.removeUser(req.params.id, req.user); res.json({ ok: true }); }));
app.post('/api/mail/test', wrap(async (req, res) => {
  const settings = await store.getSettings(), to = auth.cleanEmail(req.body?.to || req.user.email);
  if (!to) throw denied(400, 'Give an address to send the test to.');
  await sendMail(settings, { to, subject: `Test from ${settings.profile.flyerName}`, text: 'Email from your Flyer Builder site is working.\n' });
  res.json({ ok: true, to });
}));

app.get('/api/state', wrap(async (req, res) => {
  const settings = await store.getSettings();
  let issues = await store.listIssues();
  if (!issues.length) { await store.createIssue('starter'); issues = await store.listIssues(); }
  res.json({ settings: store.publicSettings(settings), issues, browser: !!findBrowser(), desktop: !!process.env.FLYER_DESKTOP, user: req.user });
}));
app.put('/api/settings', wrap(async (req, res) => {
  const was = await store.getSettings();
  const now = await store.saveSettings(req.body || {});
  if (req.body?.profile) await store.syncIssues(was.profile, now.profile, req.body.currentId);
  res.json(store.publicSettings(now));
}));

app.get('/api/issues', wrap(async (_req, res) => res.json(await store.listIssues())));
app.post('/api/issues', wrap(async (req, res) => {
  const { kind = 'starter', from } = req.body || {};
  res.json(await store.createIssue(kind, from));
}));
app.get('/api/issues/:id', wrap(async (req, res) => {
  const doc = await store.getIssue(req.params.id);
  if (!doc) throw notFound();
  res.json(doc);
}));
app.put('/api/issues/:id', wrap(async (req, res) => {
  const { base, force, ...doc } = req.body || {};
  const saved = await store.saveIssue(req.params.id, doc, { name: req.user.name, base, force: force === true });
  res.json({ ok: true, updatedAt: saved.updatedAt, editedBy: saved.editedBy });
}));
app.get('/api/issues/:id/history', wrap(async (req, res) => res.json(await store.listHistory(req.params.id))));
app.post('/api/issues/:id/restore', wrap(async (req, res) => res.json(await store.restoreHistory(req.params.id, req.body?.at))));
app.get('/api/deleted', wrap(async (req, res) => res.json(await store.listDeleted())));
app.post('/api/deleted/:id/restore', wrap(async (req, res) => res.json(await store.restoreDeleted(req.params.id))));
// Page pictures, for measuring how much of each page is black.
app.get('/api/issues/:id/pages', wrap(async (req, res) => {
  const doc = await store.getIssue(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Issue not found' });
  res.json({ images: await renderPNGs(ORIGIN, doc.id, 8) });
}));
app.get('/api/testsheet.pdf', wrap(async (req, res) => {
  const paper = ['letter', 'legal', 'tabloid'].includes(req.query.paper) ? req.query.paper : 'letter';
  const pdf = (await cleanPDF(await renderPDF(ORIGIN, null, '/testsheet/' + paper))).bytes;
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="printer-test-sheet-${paper}.pdf"` }).send(pdf);
}));
app.post('/api/proof', wrap(async (req, res) => res.json(await proofDoc(req.body?.doc || {}, (await store.getSettings()).profile))));
app.get('/api/art', wrap(async (req, res) => res.json(await searchArt(req.query.q, { all: req.query.all === '1', offset: req.query.offset }))));
app.get('/api/art/image', wrap(async (req, res) => { const { buf, type } = await artImage(req.query.url); res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=600' }).send(buf); }));
app.delete('/api/issues/:id', wrap(async (req, res) => { await store.deleteIssue(req.params.id); res.json({ ok: true }); }));

app.get('/api/issues/:id/pdf', wrap(async (req, res) => {
  const doc = await store.getIssue(req.params.id);
  if (!doc) throw notFound();
  // Every export is made plain before it leaves: no transparency anywhere, grey pictures stored as grey.
  const made = await cleanPDF(await renderPDF(ORIGIN, doc.id));
  let pdf = made.bytes, tail = '';
  res.set('x-print-check', JSON.stringify(made.report));
  if (req.query.booklet === '1') {
    if (!BOOKLET[doc.design?.paper || 'letter']) throw Object.assign(new Error('A booklet needs Letter or Half letter pages. Change the paper in Design.'), { status: 400 });
    const b = await imposeBooklet(pdf);
    pdf = b.bytes; tail = '-booklet';
    res.set({ 'x-sheets': String(b.sheets), 'x-blanks': String(b.blanks) });
  }
  const name = `${doc.meta.name || 'flyer'}-no-${doc.meta.issue || 'x'}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  res.set({ 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}${tail}.pdf"` }).send(pdf);
}));

app.get('/api/issues/:id/interview', wrap(async (req, res) => res.json((await store.getInterview(req.params.id)) || {})));
app.put('/api/issues/:id/interview', wrap(async (req, res) => { await store.saveInterview(req.params.id, req.body); res.json({ ok: true }); }));

app.get('/api/log', wrap(async (_req, res) => res.json(await store.getLog())));
app.post('/api/log', wrap(async (req, res) => res.json(await store.addLog(req.body || {}))));
app.put('/api/log', wrap(async (req, res) => res.json(await store.updateLog(req.body?.ids || [], req.body || {}))));
app.delete('/api/log/:id', wrap(async (req, res) => res.json(await store.removeLog(req.params.id))));

app.post('/api/extract', wrap(async (req, res) => res.json(await extractArticle(req.body?.url))));
app.post('/api/upload', wrap(async (req, res) => res.json({ url: await store.saveAsset(req.body?.dataUrl) })));
app.get('/api/isbn/:isbn', wrap(async (req, res) => res.json(await books.lookup(req.params.isbn))));
app.post('/api/pull/films', wrap(async (req, res) => res.json(await freeFilms({ seed: String(req.body?.seed || '').slice(0, 60), skip: Array.isArray(req.body?.skip) ? req.body.skip.slice(0, 60).map(String) : [] }))));
app.post('/api/pull/music', wrap(async (req, res) => res.json(await newMusic())));
app.get('/api/update', wrap(async (req, res) => res.json(await checkUpdate())));
app.get('/api/watch', wrap(async (req, res) => res.json(await watch({ refresh: req.query.refresh === '1' }))));
app.get('/api/store-events', wrap(async (_req, res) => res.json(await storeEvents())));
app.post('/api/keys/test', wrap(async (req, res) => res.json(req.body?.which === 'google' ? await books.testGoogleKey() : await ai.testKey())));

app.post('/api/ai/command', wrap(async (req, res) => res.json(await ai.command(req.body || {}))));
app.post('/api/ai/interview/next', wrap(async (req, res) => res.json(await ai.interviewNext(req.body || {}))));
app.post('/api/ai/read', wrap(async (req, res) => res.json(await ai.editorsRead(req.body || {}))));
app.post('/api/ai/fit', wrap(async (req, res) => res.json(await ai.fitStory(req.body || {}))));
app.post('/api/ai/interview/questions', wrap(async (req, res) => res.json(await ai.interviewQuestions(req.body || {}))));
app.post('/api/ai/interview/write', wrap(async (req, res) => res.json(await ai.interviewWrite(req.body || {}))));
app.post('/api/ai/news', wrap(async (req, res) => res.json(await ai.news(req.body || {}))));
app.post('/api/ai/import', wrap(async (req, res) => {
  const { url, doc, stats, selectedId } = req.body || {};
  const text = await ai.fetchPage(url);
  res.json(await ai.command({ doc, stats, selectedId, message: text, mode: 'import', extra: { url } }));
}));
app.post('/api/ai/art', wrap(async (req, res) => {
  const { doc, stats } = req.body || {};
  const images = await renderPNGs(ORIGIN, doc.id);
  res.json(await ai.command({ doc, stats, message: 'Review the attached page renders.', mode: 'art', images }));
}));

app.use('/assets-user', express.static(store.ASSETS, { maxAge: '1y', immutable: true }));
app.use(express.static(DIST));
app.use((req, res, next) => {
  if (req.method !== 'GET') return next(notFound());
  if (req.path.startsWith('/api/')) return next(notFound());
  const index = path.join(DIST, 'index.html');
  if (!fs.existsSync(index)) return res.status(500).send('The app has not been built yet. Run: npm run build');
  res.sendFile(index);
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500 && !err.code) console.error(err);
  res.status(status).json({ error: err.message || 'Something went wrong.', code: err.code || 'ERROR' });
});

const server = app.listen(PORT, HOST, async () => {
  console.log(`\n  Flyer Builder is running at ${PUBLIC ? PUBLIC.origin : ORIGIN}\n  Issues and pictures are stored in ${store.DATA}\n  Press Ctrl+C to stop.\n`);
  const setup = await auth.setupState();
  if (setup === 'open') console.log('  No owner account yet. Open the site in the next half hour to create it.\n');
  if (setup === 'code') console.log(`  No owner account yet. Open the site and enter this setup code: ${await auth.setupNeeded()}\n`);
  if (!process.env.NO_OPEN && !PUBLIC && HOST === '127.0.0.1' && process.stdout.isTTY) {
    const cmd = process.platform === 'win32' ? `start "" "${ORIGIN}"` : process.platform === 'darwin' ? `open "${ORIGIN}"` : `xdg-open "${ORIGIN}"`;
    exec(cmd, () => {});
  }
});
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Flyer Builder may already be running: open ${ORIGIN}` : e);
  process.exit(1);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await closeBrowser(); process.exit(0); });
