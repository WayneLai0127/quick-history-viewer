import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer, { TargetCloseError } from 'puppeteer-core';
import { readManifest, repoRoot, temporaryDirectory } from './extension.mjs';
import { startSites } from './sites.mjs';

export { textContrasts } from './contrast.mjs';
export { extensionAt, extensionWithWideScrollbar, repoRoot } from './extension.mjs';
export { showsLocalTime } from './time.mjs';

// The only place that knows the row markup. The table is the markup of older versions, for before/after recordings.
export const ROW_SELECTOR = '#rows li, #historyTable tr';

const harnesses = new WeakMap();
export const harnessOf = (page) => harnesses.get(page.browser());

export function launchChrome({ timezone, locale = 'en-US', headless = true, scrollbars = false, args = [], env = {} } = {}) {
  if (args.some((arg) => /user-data-dir|profile-directory/.test(arg))) {
    throw new Error('Only a throwaway profile is allowed');
  }
  return puppeteer.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless,
    pipe: true,
    enableExtensions: true,
    ignoreDefaultArgs: scrollbars ? ['--hide-scrollbars'] : [],
    env: { ...process.env, ...env, ...(timezone && { TZ: timezone }) },
    args: [
      '--no-first-run',
      `--lang=${locale}`,
      // macOS ignores --lang and reads this instead. Chrome also tries to open the value as a page, http://(en-us)/, which startHarness closes.
      ...(process.platform === 'darwin' ? ['-AppleLanguages', `(${locale})`] : []),
      ...args,
    ],
  });
}

export async function closeChrome(browser) {
  const { stdio } = browser.process();
  await browser.close();
  // Google's updater, started by Chrome, inherits these pipes and would keep node alive for minutes.
  for (const stream of stdio) stream?.destroy();
}

// Starts local sites and Chrome with the extension in a throwaway profile.
// Options: extensionPath, timezone, locale, headless, scrollbars, args, env.
export async function startHarness({ extensionPath = repoRoot, ...launchOptions } = {}) {
  const sites = await startSites();
  let browser;
  try {
    browser = await launchChrome(launchOptions);
    // Even a throwaway profile saves to the real Downloads folder. This holds as long as the session is attached.
    const downloads = await browser.target().createCDPSession();
    await saveTo(downloads, temporaryDirectory());
    const extension = await browser.installExtension(extensionPath);
    const popupUrl = `chrome-extension://${extension.id}/${readManifest(extensionPath).action.default_popup}`;
    const startPages = await browser.pages();
    const page = await browser.newPage();
    for (const startPage of startPages) await startPage.close();
    await page.setViewport({ width: 600, height: 500 });
    const harness = new Harness({ browser, downloads, extension, sites, popupUrl, page });
    harnesses.set(browser, harness);
    return harness;
  } catch (error) {
    if (browser) await closeChrome(browser);
    await sites.close();
    throw error;
  }
}

const saveTo = (session, downloadPath) => session.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath });

// For tests: the harness is closed when test `t` ends, whatever the result.
export async function useHarness(t, options) {
  const harness = await startHarness(options);
  t.after(() => harness.close());
  return harness;
}

class Harness {
  #errors = new WeakMap();

  constructor(fields) {
    Object.assign(this, fields);
  }

  // Really opens the page, so Chrome records the visit with its title. Returns the URL.
  async visit(name, path, { title, page = this.page } = {}) {
    const url = this.sites.page(name, path, { title });
    await page.goto(url);
    return url;
  }

  #isPopup = (target) => target.type() === 'page' && target.url().split(/[?#]/)[0] === this.popupUrl;

  // Opens the real toolbar popup on `page`. Rows arrive later: use waitForRows or wait for text.
  async openPopup(page = this.page) {
    await this.closePopup();
    await page.bringToFront();
    const opened = this.browser.waitForTarget(this.#isPopup, { timeout: 10_000 });
    const [target] = await Promise.all([opened, this.extension.triggerAction(page)]);
    const popup = await target.asPage();
    await this.#collectErrors(popup);
    await popup.waitForFunction(() => document.readyState === 'complete');
    await stableSize(popup);
    return popup;
  }

  async closePopup() {
    for (const target of this.browser.targets().filter(this.#isPopup)) {
      const popup = await target.asPage();
      await popup.close().catch(() => {});
    }
    const deadline = Date.now() + 5_000;
    while (this.browser.targets().some(this.#isPopup)) {
      if (Date.now() > deadline) throw new Error('The popup did not close');
      await wait(20);
    }
  }

  async #collectErrors(popup) {
    const errors = [];
    this.#errors.set(popup, errors);
    const session = await popup.createCDPSession();
    session.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description ?? d.text));
    session.on('Runtime.consoleAPICalled', ({ type, args }) => {
      if (type === 'error') errors.push(args.map((arg) => arg.value ?? arg.description).join(' '));
    });
    session.on('Log.entryAdded', ({ entry }) => entry.level === 'error' && errors.push(entry.text));
    // Enabling replays what was logged before this point.
    await Promise.all([session.send('Runtime.enable'), session.send('Log.enable')]);
  }

  // Uncaught exceptions and console errors since the popup opened.
  popupErrors(popup) {
    return [...this.#errors.get(popup)];
  }

  // The rows shown right now, possibly none.
  readRows(popup) {
    return popup.$$eval(ROW_SELECTOR, (rows) => rows.map((row) => ({
      text: row.innerText.trim(),
      href: row.querySelector('a')?.href,
      html: row.outerHTML,
    })));
  }

  // Waits until `ready(rows)` is true. Before asserting that something is absent, wait for a row that must be there.
  async waitForRows(popup, ready = (rows) => rows.length > 0, { timeout = 10_000 } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const rows = await this.readRows(popup);
      if (ready(rows)) return rows;
      if (Date.now() > deadline) throw new Error(`Rows not ready after ${timeout} ms: ${JSON.stringify(rows)}`);
      await wait(50);
    }
  }

  // The message that can be seen. With rows the element holds their count, for screen readers only.
  readMessage(popup) {
    return popup.$eval('#message', (node) => (node.checkVisibility() && getComputedStyle(node).clipPath === 'none' ? node.innerText : ''));
  }

  async waitForMessage(popup, text, { timeout = 10_000 } = {}) {
    await popup.waitForFunction((wanted) => {
      const node = document.getElementById('message');
      return node.innerText === wanted && node.checkVisibility() && getComputedStyle(node).clipPath === 'none';
    }, { timeout }, text);
  }

  // Presses Escape as a real keyboard does. Puppeteer's own key presses never close the popup.
  async pressEscape(popup) {
    const nativeVirtualKeyCode = { darwin: 53, linux: 9, win32: 27 }[process.platform];
    const session = await popup.createCDPSession();
    for (const type of ['rawKeyDown', 'keyUp']) {
      await session.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode })
        .catch((error) => { if (!popup.isClosed() && !/closed|detached/i.test(error.message)) throw error; });
    }
  }

  // What Chrome itself recorded, to compare with what the popup shows.
  history(popup, text = '') {
    return popup.evaluate((query) => chrome.history.search({ text: query, startTime: 0, maxResults: 1000 }), text);
  }

  // Runs `action` and returns the tab it opens.
  async waitForNewPage(action) {
    const before = new Set(this.browser.targets());
    const opened = this.browser.waitForTarget(
      (target) => target.type() === 'page' && !before.has(target) && !this.#isPopup(target),
      { timeout: 10_000 },
    );
    const acted = action().catch((error) => {
      if (!(error instanceof TargetCloseError)) throw error; // the popup may close before it answers
    });
    const [target] = await Promise.all([opened, acted]);
    return target.page();
  }

  // Runs `action`, which saves one file, and returns its name and content.
  async download(action) {
    const folder = temporaryDirectory();
    await saveTo(this.downloads, folder);
    await action();
    // Chrome's download events are lost when the popup closes, so watch the folder.
    const deadline = Date.now() + 10_000;
    let previous = 0;
    for (;;) {
      const names = readdirSync(folder);
      const [name] = names;
      const finished = names.length === 1 && !/^\.|\.crdownload$/.test(name);
      const bytes = finished ? readFileSync(path.join(folder, name)) : Buffer.alloc(0);
      if (bytes.length && bytes.length === previous) return { name, bytes, text: bytes.toString('utf8') };
      if (Date.now() > deadline) throw new Error(`No finished download: ${JSON.stringify(names)}`);
      previous = bytes.length;
      await wait(50);
    }
  }

  async close() {
    try {
      await closeChrome(this.browser);
    } finally {
      await this.sites.close();
    }
  }
}

// The popup window grows for a moment after it opens.
async function stableSize(popup) {
  let previous;
  let same = 0;
  const deadline = Date.now() + 5_000;
  while (same < 4 && Date.now() < deadline) {
    const size = await popup.evaluate(() => `${innerWidth}x${innerHeight}`);
    same = size === previous ? same + 1 : 0;
    previous = size;
    await wait(50);
  }
}
