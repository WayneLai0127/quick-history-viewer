import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { useHarness } from './harness/index.mjs';

const hrefs = (rows) => rows.map((row) => row.href);
const lastLines = (rows) => rows.map((row) => row.text.split('\n').at(-1));
const choose = (popup, scope) => popup.click(`#${scope}`);
const chosen = (popup) => popup.$eval('#scope :checked', (node) => node.id);
const message = (popup) => popup.$eval('#message', (node) => (node.checkVisibility() ? node.innerText : ''));
const waitForMessage = (popup, text) =>
  popup.waitForFunction((wanted) => document.getElementById('message').innerText === wanted, { timeout: 5_000 }, text);

// Every search from now on waits in window.held until it is released.
const holdSearches = (popup) => popup.evaluate(() => {
  const original = window.originalSearch ??= chrome.history.search.bind(chrome.history);
  window.held = [];
  chrome.history.search = (query) => new Promise((resolve, reject) => {
    window.held.push({ release: () => original(query).then(resolve), fail: () => reject(new Error('search failed')) });
  });
});
const waitForHeld = (popup, count) => popup.waitForFunction((n) => window.held.length === n, { timeout: 5_000 }, count);
const finish = (popup, index, how = 'release') => popup.evaluate((i, action) => window.held[i][action](), index, how);

// One page on shop, then 1,100 newer pages elsewhere: more than the first, quick search returns.
async function openWithLongHistory(t) {
  const harness = await useHarness(t);
  const own = await harness.visit('shop', '/own', { title: 'Own page' });
  const popup = await harness.openPopup();
  await popup.evaluate(async () => {
    for (let i = 0; i < 1100; i += 100) {
      await Promise.all(Array.from({ length: 100 }, (_, k) => chrome.history.addUrl({ url: `https://news.example/${i + k}` })));
    }
  });
  await harness.waitForRows(popup);
  return { harness, popup, own };
}

test('"All sites" lists the 20 newest pages with their site, and "This site" restores the list', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Cart' });
  for (let n = 1; n <= 18; n++) await harness.visit(n % 2 ? 'news' : 'www.docs', `/${n}`, { title: `Page ${n}` });
  await harness.visit('shop', '/orders', { title: 'Orders' });
  await harness.visit('blog', '/', { title: 'Blog' });
  await harness.visit('shop', '/', { title: 'Shop' });
  const popup = await harness.openPopup();
  const own = await harness.waitForRows(popup);
  assert.equal(await chosen(popup), 'site');
  assert.equal(own.length, 3);
  assert.ok(lastLines(own).every((line) => !line.includes('shop')), lastLines(own).join());

  await choose(popup, 'all');
  const all = await harness.waitForRows(popup, (rows) => rows.length === 20);
  const newest = (await harness.history(popup)).sort((a, b) => b.lastVisitTime - a.lastVisitTime).slice(0, 20);
  assert.deepEqual(hrefs(all), newest.map((item) => item.url));
  assert.ok(!hrefs(all).includes(cart));
  for (const [i, name] of [[0, 'shop'], [1, 'blog'], [3, 'docs'], [4, 'news']]) {
    assert.ok(lastLines(all)[i].endsWith(` · ${harness.sites.host(name)}`), lastLines(all)[i]);
  }

  await popup.type('#search', 'cart');
  assert.deepEqual(hrefs(await harness.readRows(popup)), [cart]);
  await holdSearches(popup);
  await choose(popup, 'site');
  assert.deepEqual(await harness.readRows(popup), [own[2]]);
  await popup.click('#search', { count: 3 });
  await popup.keyboard.press('Backspace');
  assert.deepEqual(await harness.readRows(popup), own);
  await choose(popup, 'all');
  assert.deepEqual(await harness.readRows(popup), all);
  assert.equal(await popup.evaluate(() => window.held.length), 0, 'Chrome was asked again');
  assert.deepEqual(harness.popupErrors(popup), []);

  const again = await harness.openPopup();
  assert.deepEqual(await harness.waitForRows(again), own);
  assert.equal(await chosen(again), 'site');
});

test('a long history shows its newest pages first, and is searched once it is complete', async (t) => {
  const { harness, popup, own } = await openWithLongHistory(t);
  await holdSearches(popup);
  await choose(popup, 'all');
  await waitForHeld(popup, 1);
  await finish(popup, 0);
  const newest = await harness.waitForRows(popup, (rows) => rows.length === 20);
  await waitForHeld(popup, 2);

  await wait(200); // past the delay of the loading message
  await popup.type('#search', 'own');
  assert.deepEqual(await harness.readRows(popup), []);
  assert.equal(await message(popup), 'Loading…');
  await popup.click('#search', { count: 3 });
  await popup.keyboard.press('Backspace');
  assert.deepEqual(await harness.readRows(popup), newest);

  await popup.focus('#rows li:nth-child(3) a');
  await popup.evaluate(() => { window.focused = document.activeElement; });
  await finish(popup, 1);
  await wait(300);
  assert.ok(await popup.evaluate(() => window.focused.matches('#rows a') && window.focused === document.activeElement), 'The focused row was replaced');
  assert.deepEqual(await harness.readRows(popup), newest);

  await popup.type('#search', 'own');
  assert.deepEqual(hrefs(await harness.readRows(popup)), [own]);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('when the rest of a long history cannot be loaded, the newest pages stay', async (t) => {
  const { harness, popup, own } = await openWithLongHistory(t);
  await holdSearches(popup);
  await choose(popup, 'all');
  await waitForHeld(popup, 1);
  await finish(popup, 0);
  const newest = await harness.waitForRows(popup, (rows) => rows.length === 20);
  await waitForHeld(popup, 2);
  await finish(popup, 1, 'fail');
  await wait(300);
  assert.deepEqual(await harness.readRows(popup), newest);
  assert.equal(await message(popup), '');
  assert.equal(harness.popupErrors(popup).length, 1);

  // Part of the history is neither searched nor ranked.
  await choose(popup, 'visited');
  assert.deepEqual(await harness.readRows(popup), []);
  assert.equal(await message(popup), 'History could not be loaded');
  await choose(popup, 'recent');
  assert.deepEqual(await harness.readRows(popup), newest);
  await popup.type('#search', 'news');
  assert.deepEqual(await harness.readRows(popup), []);
  assert.equal(await message(popup), 'History could not be loaded');

  await popup.click('#search', { count: 3 });
  await popup.keyboard.type('own');
  await choose(popup, 'site');
  await choose(popup, 'all');
  for (const index of [2, 3]) {
    await waitForHeld(popup, index + 1);
    await finish(popup, index);
  }
  assert.deepEqual(hrefs(await harness.waitForRows(popup)), [own]);
});

test('a late answer for all sites does not replace a newer one', async (t) => {
  const harness = await useHarness(t);
  const popup = await harness.openPopup();
  await waitForMessage(popup, 'No history');
  await popup.evaluate(() => {
    window.answers = [];
    chrome.history.search = () => new Promise((resolve) => {
      window.answers.push((name, count) => resolve(Array.from({ length: count }, (_, i) => ({ url: `https://${name}.example/${i}`, title: name, lastVisitTime: 2000 - i }))));
    });
  });
  const rerun = () => popup.evaluate(() => { document.dispatchEvent(new Event('DOMContentLoaded')); });
  const answer = async (index, name, count) => {
    await popup.waitForFunction((n) => window.answers.length > n, { timeout: 5_000 }, index);
    await popup.evaluate((i, ...args) => window.answers[i](...args), index, name, count);
  };
  await rerun();
  await answer(0, 'older', 1000);
  await popup.waitForFunction(() => window.answers.length === 2);
  await rerun();
  await answer(2, 'newer', 30);
  await harness.waitForRows(popup, (rows) => rows[0]?.text.startsWith('newer'));
  await answer(1, 'older', 1100);
  await wait(300);
  assert.match((await harness.readRows(popup))[0].text, /^newer/);

  // An outdated run does not ask for the rest.
  await rerun();
  await popup.waitForFunction(() => window.answers.length === 4);
  await rerun();
  await popup.waitForFunction(() => window.answers.length === 5);
  await answer(3, 'older', 1000);
  await wait(100);
  assert.equal(await popup.evaluate(() => window.answers.length), 5);
});

test('text typed while all sites load gives results when they arrive', async (t) => {
  const { harness, popup, own } = await openWithLongHistory(t);
  await popup.type('#search', 'own');
  await holdSearches(popup);
  await choose(popup, 'all');
  await waitForHeld(popup, 1);
  await finish(popup, 0);
  await waitForHeld(popup, 2);
  await waitForMessage(popup, 'Loading…');
  assert.deepEqual(await harness.readRows(popup), []);
  await finish(popup, 1);
  assert.deepEqual(hrefs(await harness.waitForRows(popup)), [own]);
  assert.equal(await message(popup), '');
});

test('a slow switch keeps the old rows for a moment, and can be taken back', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('news', '/', { title: 'News' });
  await harness.visit('shop', '/', { title: 'Shop' });
  const popup = await harness.openPopup();
  const own = await harness.waitForRows(popup);
  await holdSearches(popup);
  const early = await popup.evaluate(async () => {
    document.getElementById('all').click();
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    return { rows: document.querySelectorAll('#rows li').length, message: document.getElementById('message').textContent };
  });
  assert.deepEqual(early, { rows: 1, message: '' });
  await waitForMessage(popup, 'Loading…');
  assert.deepEqual(await harness.readRows(popup), []);

  await choose(popup, 'site');
  assert.deepEqual(await harness.readRows(popup), own);
  assert.equal(await message(popup), '');
  await choose(popup, 'all');
  await choose(popup, 'site');
  assert.equal(await popup.evaluate(() => window.held.length), 1, 'The same load was started twice');
  await finish(popup, 0);
  await wait(200);
  assert.deepEqual(await harness.readRows(popup), own);
  await choose(popup, 'all');
  assert.equal((await harness.readRows(popup)).length, 2);
});

test('a failed load of all sites leaves this site working, and is tried again', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('news', '/', { title: 'News' });
  await harness.visit('shop', '/', { title: 'Shop' });
  const popup = await harness.openPopup();
  const own = await harness.waitForRows(popup);
  await holdSearches(popup);
  await choose(popup, 'all');
  await finish(popup, 0, 'fail');
  await waitForMessage(popup, 'History could not be loaded');
  assert.deepEqual(await harness.readRows(popup), []);
  await choose(popup, 'site');
  assert.deepEqual(await harness.readRows(popup), own);
  assert.equal(await message(popup), '');
  await choose(popup, 'all');
  await waitForHeld(popup, 2);
  await finish(popup, 1);
  assert.equal((await harness.waitForRows(popup, (rows) => rows.length === 2)).length, 2);
  assert.equal(await message(popup), '');
  assert.equal(harness.popupErrors(popup).length, 1);
});

test('the arrow keys switch between this site and all sites', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('news', '/', { title: 'News' });
  await harness.visit('shop', '/', { title: 'Shop' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  await popup.keyboard.down('Shift');
  await popup.keyboard.press('Tab');
  await popup.keyboard.up('Shift');
  for (const [key, scope, count] of [['ArrowRight', 'all', 2], ['ArrowLeft', 'site', 1]]) {
    await popup.keyboard.press(key);
    assert.equal(await chosen(popup), scope);
    await harness.waitForRows(popup, (rows) => rows.length === count);
    assert.equal(await popup.$eval(`label:has(#${scope})`, (node) => getComputedStyle(node).outlineStyle), 'solid');
  }
});
