// The popup before and after its split into modules. Compares with bf223e7, so it throws once a later change alters the rows.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = 'bf223e7';

// 22 pages, two more than the popup lists.
async function visitAll(harness) {
  for (let n = 1; n <= 16; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  await harness.visit('docs', `/help?from=${harness.sites.host('shop')}`, { title: 'Docs help page' });
  await harness.visit('shop', '/unclosed', { title: 'An <i>unclosed tag' });
  await harness.visit('shop', '/empty', { title: '' });
  await harness.visit('shop', `/search?q="blue shoes" 'x'>`, { title: 'Search "blue shoes"' });
  await harness.visit('shop', '/markup', { title: '<b>Bold</b> & <i>italic</i> guide' });
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
}

const snapshot = (popup) => settle(popup).then(() => popup.evaluate(() => {
  const nodes = [document.documentElement, ...document.querySelectorAll('body, body *')];
  return {
    table: document.getElementById('historyTable').outerHTML,
    rows: document.querySelectorAll('#historyTable tr').length,
    size: `${innerWidth}x${innerHeight}`,
    layout: nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return [node.tagName, x, y, width, height, ...[...style].map((name) => `${name}:${style.getPropertyValue(name)}`)].join(';');
    }),
  };
}));

// Opens the popup of an extension on the current page and passes it to `use`.
async function withPopup({ browser, page }, extension, use) {
  const url = `chrome-extension://${extension.id}/popup.html`;
  const opened = browser.waitForTarget((target) => target.url() === url, { timeout: 10_000 });
  await page.bringToFront();
  const [target] = await Promise.all([opened, extension.triggerAction(page)]);
  const popup = await target.asPage();
  const errors = [];
  const session = await popup.createCDPSession();
  session.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description ?? d.text));
  session.on('Runtime.consoleAPICalled', ({ type, args }) => type === 'error' && errors.push(args.map((arg) => arg.value ?? arg.description).join(' ')));
  session.on('Log.entryAdded', ({ entry }) => entry.level === 'error' && errors.push(entry.text));
  await Promise.all([session.send('Runtime.enable'), session.send('Log.enable')]);
  try {
    return await use(popup, errors);
  } finally {
    const closed = popup.isClosed() ? undefined : new Promise((resolve) => popup.once('close', resolve));
    await popup.close().catch(() => {});
    await closed;
  }
}

const waitForRowCount = (popup, count) =>
  popup.waitForFunction((n) => document.querySelectorAll('#historyTable tr').length === n, { timeout: 10_000 }, count);

// The popup window follows its content a moment later.
async function settle(popup) {
  let size;
  let same = 0;
  for (let n = 0; n < 100 && same < 10; n++) {
    const now = await popup.evaluate(() => `${innerWidth}x${innerHeight}`);
    same = now === size ? same + 1 : 0;
    size = now;
    await wait(50);
  }
  assert.equal(same, 10, 'The popup size did not settle');
}

export default async function moduleSplit({ startHarness, clip, extensionAt }) {
  // Both versions in one Chrome read the same history, so nothing needs to be normalised.
  const shared = await startHarness();
  const versions = {
    before: await shared.browser.installExtension(extensionAt(BEFORE)),
    after: shared.extension,
  };
  const results = [];
  const compare = async (name, use) => {
    const before = await withPopup(shared, versions.before, use);
    const after = await withPopup(shared, versions.after, use);
    assert.deepEqual(after, before, name);
    results.push(`${name}: identical, ${before.rows} rows, ${before.table.length} characters of table HTML, popup ${before.size}`);
  };

  await compare('Tab with no site', async (popup, errors) => {
    const deadline = Date.now() + 5_000;
    while (!errors.length && Date.now() < deadline) await wait(50);
    await wait(300); // a second error would arrive now
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Missing required property 'text'/);
    return snapshot(popup);
  });
  await visitAll(shared);
  await compare('Popup opened', async (popup, errors) => {
    await waitForRowCount(popup, 20);
    assert.deepEqual(errors, []);
    return snapshot(popup);
  });
  await compare('Popup logic run twice', async (popup, errors) => {
    await waitForRowCount(popup, 20);
    await popup.evaluate(() => {
      window.queries = [];
      for (const [api, name] of [[chrome.tabs, 'query'], [chrome.history, 'search']]) {
        const original = api[name].bind(api);
        api[name] = (...args) => {
          window.queries.push([name, args[0]]);
          return original(...args);
        };
      }
      document.dispatchEvent(new Event('DOMContentLoaded'));
    });
    await waitForRowCount(popup, 60);
    assert.deepEqual(errors, []);
    const queries = await popup.evaluate(() => window.queries);
    assert.deepEqual(queries.map(([name]) => name), ['query', 'search']);
    return { ...await snapshot(popup), queries };
  });
  console.log(results.join('\n'));

  const pair = [await startHarness({ extensionPath: extensionAt(BEFORE) }), await startHarness()];
  await Promise.all(pair.map(visitAll));
  const popups = [];
  const texts = [];
  for (const harness of pair) {
    const popup = await harness.openPopup();
    const rows = await harness.waitForRows(popup, (all) => all.length === 20);
    popups.push(popup);
    texts.push(rows.map((row) => row.text));
  }
  assert.deepEqual(texts[1], texts[0], 'The visits crossed a minute. Record again');
  await clip(popups, { caption: `Left: before (${BEFORE}). Right: after, split into modules. Same visits in two Chromes.` }, async () => {
    await wait(3000);
    for (let step = 0; step < 12; step++) {
      await Promise.all(popups.map((popup) => popup.evaluate(() => scrollBy({ top: 100, behavior: 'smooth' }))));
      await wait(400);
    }
  });

  await shared.page.goto(shared.sites.textPage(
    'Before and after in one Chrome, same history',
    `Compared: table HTML, popup size, position and computed style of every element. On the second run also the arguments of both Chrome queries.\n\n${results.join('\n\n')}`,
  ));
  await clip(shared.page, { caption: 'Result of the exact comparison. Nothing is normalised.', hold: 5 });
}
