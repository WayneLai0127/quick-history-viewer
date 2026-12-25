import assert from 'node:assert/strict';
import test from 'node:test';
import { useHarness } from './harness/index.mjs';

const NO_MATCH = 'No matching pages';
const hrefs = (rows) => rows.map((row) => row.href);
const names = (rows) => rows.map((row) => row.text.split('\n')[0]);
const message = (popup) => popup.$eval('#message', (node) => (node.checkVisibility() ? node.innerText : ''));

async function clear(popup) {
  await popup.click('#search', { count: 3 });
  await popup.keyboard.press('Backspace');
}

// Typing is handled at once, so the rows can be read right after it.
async function search(harness, popup, text) {
  await clear(popup);
  await popup.keyboard.type(text);
  assert.equal(await popup.$eval('#search', (node) => node.value), text);
  return harness.readRows(popup);
}

const countSearches = (popup) => popup.evaluate(() => {
  const original = chrome.history.search.bind(chrome.history);
  window.searches = 0;
  chrome.history.search = (query) => {
    window.searches++;
    return original(query);
  };
});

test('typing filters all pages of the site, and clearing restores the list', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/oldest', { title: 'Blue Shoes' });
  await harness.visit('shop', '/sale/42', { title: 'Everything must go' });
  await harness.visit('docs', '/blue', { title: 'Blue on another site' });
  for (let n = 1; n <= 23; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  const popup = await harness.openPopup();
  const all = await harness.waitForRows(popup);
  assert.equal(all.length, 20);
  assert.ok(!hrefs(all).includes(url));
  await countSearches(popup);

  assert.equal(await popup.evaluate(() => document.activeElement.id), 'search');
  await popup.keyboard.type('BLUE');
  assert.deepEqual(hrefs(await harness.readRows(popup)), [url]);
  assert.equal(await message(popup), '');

  assert.deepEqual(names(await search(harness, popup, 'sale/42')), ['Everything must go']);
  assert.deepEqual(names(await search(harness, popup, 'shoes blue')), ['Blue Shoes']);
  assert.equal((await search(harness, popup, 'item')).length, 20);

  assert.deepEqual(await search(harness, popup, 'nothing like this'), []);
  assert.equal(await message(popup), NO_MATCH);

  await clear(popup);
  assert.deepEqual(await harness.readRows(popup), all);
  assert.equal(await message(popup), '');
  assert.equal(await popup.evaluate(() => window.searches), 0);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('typed HTML is only text', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/', { title: '<b>x</b>' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  assert.deepEqual(hrefs(await search(harness, popup, '<b>x</b>')), [url]);
  assert.deepEqual(await search(harness, popup, '<img src=x onerror="window.hit=1"><b>x</b>'), []);
  assert.equal(await message(popup), NO_MATCH);
  assert.equal(await popup.$$eval('img, b', (all) => all.length), 0);
  assert.equal(await popup.evaluate(() => window.hit), undefined);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('typing keeps the message of a list that is empty anyway', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/');
  await (await harness.openPopup()).evaluate((page) => chrome.history.deleteUrl({ url: page }), url);
  const popup = await harness.openPopup();
  await popup.waitForFunction(() => document.getElementById('message').innerText === 'No history for this site');
  await search(harness, popup, 'shop');
  assert.equal(await message(popup), 'No history for this site');
});

test('text typed before the history has loaded, and after a rerun, is applied', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Cart' });
  await harness.visit('shop', '/orders', { title: 'Orders' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);

  await popup.evaluateOnNewDocument(() => {
    const original = chrome.history.search.bind(chrome.history);
    chrome.history.search = async (query) => {
      await new Promise((resolve) => { window.release = resolve; });
      return original(query);
    };
  });
  await popup.reload();
  await popup.waitForFunction(() => window.release);
  assert.deepEqual(await search(harness, popup, 'cart'), []);
  await popup.waitForFunction(() => document.getElementById('message').innerText === 'Loading…');
  await popup.evaluate(() => window.release());
  assert.deepEqual(hrefs(await harness.waitForRows(popup)), [cart]);

  // Two runs: the older search finishes last, and must not win.
  const added = harness.sites.page('shop', '/cart/added');
  await popup.evaluate(async (url) => {
    const releases = [];
    const original = chrome.history.search;
    chrome.history.search = async () => {
      const items = releases.length ? [{ url, title: 'Newer cart', lastVisitTime: 2 }] : [{ url, title: 'Older cart', lastVisitTime: 1 }];
      await new Promise((resolve) => { releases.push(resolve); });
      return items;
    };
    for (let run = 1; run <= 2; run++) {
      document.dispatchEvent(new Event('DOMContentLoaded'));
      while (releases.length < run) await new Promise((resolve) => { setTimeout(resolve); });
    }
    releases[1]();
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    releases[0]();
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    chrome.history.search = original;
  }, added);
  assert.deepEqual(names(await harness.readRows(popup)), ['Newer cart']);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('unfinished input of an input method does not filter', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('shop', '/tokyo', { title: '東京' });
  await harness.visit('shop', '/cart', { title: 'Cart' });
  const popup = await harness.openPopup();
  const all = await harness.waitForRows(popup, (rows) => rows.length === 2);
  const session = await popup.createCDPSession();
  await session.send('Input.imeSetComposition', { text: 'ㄉㄨㄥ', selectionStart: 3, selectionEnd: 3 });
  assert.equal(await popup.$eval('#search', (node) => node.value), 'ㄉㄨㄥ');
  assert.deepEqual(await harness.readRows(popup), all);

  // Also when a load ends in the meantime.
  const added = harness.sites.page('shop', '/added');
  await popup.evaluate(async (url) => {
    await chrome.history.addUrl({ url });
    document.dispatchEvent(new Event('DOMContentLoaded'));
  }, added);
  assert.equal((await harness.waitForRows(popup, (rows) => rows[0]?.href === added)).length, 3);
  await session.send('Input.insertText', { text: '東' });
  assert.equal(await popup.$eval('#search', (node) => node.value), '東');
  assert.deepEqual(names(await harness.readRows(popup)), ['東京']);
});
