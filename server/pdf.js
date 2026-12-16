import { guardPage } from './netguard.js';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getBackend } from './backend.js';

// Uses the Chrome or Edge already installed on this computer, so there is no
// 170 MB browser download. Set CHROME_PATH to point somewhere else.
export function findBrowser() {
  if (process.env.FLYER_NO_BROWSER) return null;
  if (getBackend()) return 'built-in';
  return findChrome();
}
function findChrome() {
  const env = process.env;
  const list = [env.CHROME_PATH];
  if (process.platform === 'win32') {
    for (const base of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA]) {
      if (!base) continue;
      list.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      list.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      try { list.push(execFileSync('which', [name], { encoding: 'utf8' }).trim()); } catch { /* not installed */ }
    }
  }
  return list.find(p => p && fs.existsSync(p)) || null;
}

let browserPromise = null;
export async function getBrowser() {
  const exe = findChrome();
  if (!exe) throw Object.assign(new Error('No Chrome or Edge found on this computer.'), { status: 501, code: 'NO_BROWSER' });
  if (!browserPromise) {
    // Loaded only here: the desktop program draws with its own browser and ships without this package.
    browserPromise = import('puppeteer-core').then(m => m.default.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] }))
      .then(b => { b.on('disconnected', () => { browserPromise = null; }); return b; })
      .catch(e => { browserPromise = null; throw e; });
  }
  return browserPromise;
}
export async function closeBrowser() {
  if (browserPromise) { try { (await browserPromise).close(); } catch { /* already gone */ } }
}

let renderKey = '';
export const setRenderKey = k => { renderKey = k; };
async function openPrintPage(origin, id, path) {
  const b = await getBrowser();
  const page = await b.newPage();
  await page.setViewport({ width: 900, height: 1200, deviceScaleFactor: 1.5 });
  // The renderer signs in with a key only this process knows. It is a cookie for this machine's own address, so it is never sent to a picture's host.
  if (renderKey) await page.setCookie({ name: 'fb_render', value: renderKey, url: origin, httpOnly: true, sameSite: 'Strict' });
  await guardPage(page, origin);
  await page.goto(path ? origin + path : `${origin}/print/${id}`, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction(() => window.__FLYER_READY === true, { timeout: 20000 });
  return page;
}

export async function renderPDF(origin, id, path) {
  if (getBackend()) return getBackend().pdf(path ? origin + path : `${origin}/print/${id}`);
  const page = await openPrintPage(origin, id, path);
  try {
    return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  } finally { await page.close(); }
}

// PNG of each page, for the art-director pass.
export async function renderPNGs(origin, id, max = 2) {
  if (getBackend()) return getBackend().pngs(`${origin}/print/${id}`, max);
  const page = await openPrintPage(origin, id);
  try {
    const out = [];
    for (const el of (await page.$$('.page')).slice(0, max)) {
      out.push(Buffer.from(await el.screenshot({ type: 'png' })).toString('base64'));
    }
    return out;
  } finally { await page.close(); }
}
