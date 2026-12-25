import assert from 'node:assert/strict';
import test from 'node:test';
import { useHarness } from './harness/index.mjs';
import { fixtureExtension } from './harness/fixture-extension.mjs';

test('the real popup lists the visited pages of the current site', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const order = await harness.visit('shop', '/orders/new', { title: 'New order' });
  const popup = await harness.openPopup();
  const rows = await harness.waitForRows(popup, (all) => all.length === 2);

  assert.equal(popup.url(), harness.popupUrl);
  assert.deepEqual(rows.map((row) => row.href), [order, cart]);
  assert.match(rows[0].text, /New order/);
  assert.match(rows[1].text, /Shopping cart/);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('the popup can read the tab it is opened on and no other tab', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  await harness.visit('news', '/', { title: 'News', page: await harness.browser.newPage() });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  const tabs = await popup.evaluate(() => chrome.tabs.query({}));
  assert.deepEqual(tabs.map((tab) => [tab.index, tab.url, tab.title]), [[0, url, 'Shopping cart'], [1, undefined, undefined]]);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('Chrome binds Alt+1 to opening the popup and knows no other command', async (t) => {
  const harness = await useHarness(t);
  const popup = await harness.openPopup();
  const commands = await popup.evaluate(() => chrome.commands.getAll());
  assert.deepEqual(commands.map((command) => command.name), ['_execute_action']);
  assert.match(commands[0].shortcut, /^(⌥1|Alt\+1)$/); // macOS shows the symbol
});

test('running the popup logic again replaces the rows', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const order = await harness.visit('shop', '/orders/new', { title: 'New order' });
  const added = harness.sites.page('shop', '/added');
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (all) => all.length === 2);

  await popup.evaluate(async (url) => {
    await chrome.history.addUrl({ url });
    document.dispatchEvent(new Event('DOMContentLoaded'));
  }, added);
  const rows = await harness.waitForRows(popup, (all) => all.some((row) => row.href === added));
  assert.deepEqual(rows.map((row) => row.href), [added, order, cart]);

  // Two runs at the same time: the second starts while the first one searches.
  await popup.evaluate(() => {
    const search = chrome.history.search.bind(chrome.history);
    window.searches = 0;
    let started = 0;
    chrome.history.search = (query) => {
      if (++started === 1) document.dispatchEvent(new Event('DOMContentLoaded'));
      const result = search(query);
      result.then(() => window.searches++);
      return result;
    };
    document.dispatchEvent(new Event('DOMContentLoaded'));
  });
  await popup.waitForFunction(() => window.searches === 2);
  assert.deepEqual((await harness.readRows(popup)).map((row) => row.href), [added, order, cart]);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('a new harness starts on one blank tab with no history', async (t) => {
  const harness = await useHarness(t);
  assert.deepEqual((await harness.browser.pages()).map((page) => page.url()), ['about:blank']);
  assert.deepEqual(await harness.history(await harness.openPopup()), []);
});

test('a popup link opens the page in a new tab', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  const opened = await harness.waitForNewPage(() => popup.click('a'));
  await opened.waitForFunction(() => document.title === 'Shopping cart');
  assert.equal(opened.url(), cart);
});

test('the popup follows the tab it is opened on, and can be opened again', async (t) => {
  const harness = await useHarness(t);
  const other = await harness.browser.newPage();
  const shop = await harness.visit('shop', '/a');
  const news = await harness.visit('news', '/b', { page: other });
  for (const [page, url] of [[harness.page, shop], [other, news], [harness.page, shop]]) {
    const rows = await harness.waitForRows(await harness.openPopup(page));
    assert.deepEqual(rows.map((row) => row.href), [url]);
  }
});

for (const [timezone, offset] of [['Pacific/Kiritimati', -840], ['Pacific/Pago_Pago', 660]]) {
  test(`the popup runs in the ${timezone} time zone and in English`, async (t) => {
    const harness = await useHarness(t, { timezone });
    await harness.visit('shop', '/');
    const popup = await harness.openPopup();
    assert.deepEqual(await popup.evaluate(() => {
      const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions();
      return { timeZone, locale, offset: new Date().getTimezoneOffset() };
    }), { timeZone: timezone, locale: 'en-US', offset });
  });
}

test('popupErrors reports errors from before and after the popup was handed over', async (t) => {
  const harness = await useHarness(t, {
    extensionPath: fixtureExtension({ script: "console.error('early'); setTimeout(() => { throw new Error('late'); }, 1500);" }),
  });
  const popup = await harness.openPopup();
  await popup.waitForFunction(() => performance.now() > 1700);
  const errors = harness.popupErrors(popup);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /early/);
  assert.match(errors[1], /late/);
});

test('only a throwaway profile is allowed', async () => {
  const { launchChrome } = await import('./harness/index.mjs');
  assert.throws(() => launchChrome({ args: ['--user-data-dir=/tmp/x'] }), /throwaway/);
});
