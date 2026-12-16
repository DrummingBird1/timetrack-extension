// Real-browser harness: launches Chrome for Testing with the unpacked extension
// loaded, so tests drive the actual popup / dashboard / service worker instead of
// a hand-written chrome.* mock. Run with `pnpm test:e2e`.

import puppeteer from 'puppeteer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// TT_EXTENSION_PATH points the whole suite at another build of the extension — e.g. the store zip
// extracted to a temp folder (see CONTRIBUTING.md "Testing the package that ships").
export const EXT_PATH = process.env.TT_EXTENSION_PATH
  ? path.resolve(process.env.TT_EXTENSION_PATH)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export { sleep };

/** Poll until `fn()` returns truthy (or throw after `timeout` ms). */
export async function waitFor(fn, { timeout = 8000, interval = 50, message = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${message}`);
    await sleep(interval);
  }
}

/** TT_BROWSER runs the suite in another Chromium browser (the path of its executable, e.g. Microsoft Edge). `sound`: muted Chrome never reports a tab as audible. */
/** `args` adds Chrome flags (e.g. --ignore-certificate-errors for a local HTTPS test server). `lang` sets the browser's own UI language (--lang), which is what picks the manifest's _locales folder. */
export async function launch({ lang, args = [], extPath = EXT_PATH, userDataDir, sound = false, executablePath = process.env.TT_BROWSER || undefined } = {}) {
  const browser = await puppeteer.launch({
    headless: true,
    pipe: true,
    ...(executablePath ? { executablePath } : {}),
    ...(sound ? { ignoreDefaultArgs: ['--mute-audio'] } : {}),
    enableExtensions: [extPath],
    ...(userDataDir ? { userDataDir } : {}),
    args: ['--no-sandbox', '--no-first-run', '--window-size=1400,900', ...(lang ? [`--lang=${lang}`] : []), ...args],
    ...(lang ? { env: { ...process.env, LANGUAGE: lang } } : {}),     // Linux reads the UI language from here
  });

  const swTarget = await browser.waitForTarget(
    (t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'),
    { timeout: 20000 },
  );
  const id = new URL(swTarget.url()).host;
  const base = `chrome-extension://${id}/`;
  const errors = [];
  let workerSession = null;          // our debugger on the worker; it keeps an MV3 worker alive (see restartWorker)

  // Surface uncaught errors / console.error from the service worker too (it has no Page).
  try {
    const cdp = workerSession = await swTarget.createCDPSession();
    await cdp.send('Runtime.enable');
    cdp.on('Runtime.exceptionThrown', (e) => errors.push(`[service worker] exception: ${e.exceptionDetails?.exception?.description || e.exceptionDetails?.text}`));
    cdp.on('Runtime.consoleAPICalled', (e) => {
      if (e.type === 'error') errors.push(`[service worker] console.error: ${e.args.map((a) => a.value ?? a.description).join(' ')}`);
    });
  } catch { /* the worker can be torn down mid-attach; page-level checks still apply */ }

  /** Open an extension page and record every uncaught error / console.error on it. */
  async function openPage(rel, { viewport = { width: 1400, height: 900 }, init = null } = {}) {
    const page = await browser.newPage();
    await page.setViewport(viewport);
    if (init) await page.evaluateOnNewDocument(init);        // runs before the page's own scripts
    page.on('pageerror', (e) => errors.push(`[${rel}] pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`[${rel}] console.error: ${m.text()}`);
    });
    page.on('dialog', async (d) => {
      ext.dialogs.push({ type: d.type(), message: d.message() });
      if (ext.dismiss?.(d.message())) await d.dismiss(); else await d.accept(ext.promptAnswer);
    });
    await page.goto(base + rel, { waitUntil: 'load' });
    // The dashboard reads its settings before it listens; a click in the first moment would be lost.
    if (rel.includes('dashboard.html')) await page.waitForSelector('#summaryCards .stat-card', { timeout: 5000 }).catch(() => {});
    return page;
  }

  // A throwaway extension-origin page used to run code with chrome.* access.
  const ops = await openPage('src/popup/popup.html');

  const ext = {
    browser, id, base, errors, openPage, ops,
    dialogs: [],        // every alert/confirm/prompt the extension raised
    promptAnswer: '',   // text returned to prompt() dialogs
    dismiss: /** @type {null | ((message: string) => boolean)} */ (null),   // dialogs to answer with Cancel

    /** Run `fn(...args)` inside an extension page (has the chrome.* APIs). */
    run: (fn, ...args) => ops.evaluate(fn, ...args),

    /** Import a snapshot through the extension's own storage.js. */
    async seed(snapshot, mode = 'replace') {
      return ops.evaluate(async (url, snap, m) => {
        const s = await import(url);
        return s.importAll(snap, { mode: m, includeSettings: false });
      }, `${base}src/lib/storage.js`, snapshot, mode);
    },

    async getSettings() {
      return ops.evaluate(async (url) => (await import(url)).getSettings(), `${base}src/lib/storage.js`);
    },
    async saveSettings(patch) {
      return ops.evaluate(async (url, p) => (await import(url)).saveSettings(p), `${base}src/lib/storage.js`, patch);
    },

    /**
     * Stop the service worker and start it again, like the browser does when it has been idle. The debugger
     * session the harness holds on the worker keeps it alive, so that is dropped first (and not re-attached:
     * errors from the worker after this call are not captured).
     */
    async restartWorker() {
      if (workerSession) { await workerSession.detach().catch(() => {}); workerSession = null; }
      const cdp = await ops.createCDPSession();
      await cdp.send('ServiceWorker.enable');
      const stopped = new Promise((resolve) => cdp.on('ServiceWorker.workerVersionUpdated', (e) => {
        if (e.versions.some((v) => (v.scriptURL || '').endsWith('/background.js') && v.runningStatus === 'stopped')) resolve(true);
      }));
      await cdp.send('ServiceWorker.stopAllWorkers');
      const didStop = await Promise.race([stopped, sleep(8000).then(() => false)]);
      await cdp.detach().catch(() => {});
      await ext.message('getLive');                         // any message from an extension page wakes the worker
      return didStop;
    },

    /** Wipe all extension storage so each test starts from a clean slate. */
    async reset() {
      await ops.evaluate(async () => {
        await chrome.storage.local.clear();
        await chrome.storage.sync.clear();
        await chrome.storage.session.clear();
      });
      errors.length = 0;
      ext.dialogs.length = 0;
      ext.promptAnswer = '';
      ext.dismiss = null;
    },

    /** Ask the service worker something (same path popup/dashboard use). */
    message: (type, extra = {}) => ops.evaluate((m) => chrome.runtime.sendMessage(m), { type, ...extra }),

    async close() { await browser.close(); },
  };

  // The extension opens a welcome tab on first install; it is noise for tests. It also marks the moment the
  // install step has saved its language: a test that saves settings earlier could have them overwritten.
  await browser.waitForTarget((t) => t.url().includes('#welcome'), { timeout: 5000 }).catch(() => {});
  for (const p of await browser.pages()) {
    if (p.url().includes('#welcome')) await p.close();
  }
  return ext;
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Is this tag or commit here? (CI checks out without history, so tests that need an older release skip there.) */
export const hasRelease = (ref) => { try { execFileSync('git', ['cat-file', '-e', `${ref}^{commit}`], { cwd: REPO, stdio: 'ignore' }); return true; } catch { return false; } };
/** Write the extension as it was at a tag or commit into `dir`, file by file, so nothing in the repository is touched. */
export function unpackRelease(ref, dir) {
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', ref, 'extension'], { cwd: REPO, encoding: 'utf8' });
  for (const file of files.split(/\r?\n/).filter(Boolean)) {
    const target = path.join(dir, file.replace(/^extension\//, ''));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, execFileSync('git', ['show', `${ref}:${file}`], { cwd: REPO, maxBuffer: 64 * 1024 * 1024 }));
  }
}

/** Tiny local web server so tests can navigate to a real http://localhost:PORT page. */
export function startServer() {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>test page</title><h1>test page</h1>');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }),
      });
    });
  });
}
