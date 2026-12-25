import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { temporaryDirectory } from './harness/extension.mjs';
import { useHarness } from './harness/index.mjs';

const NO_HISTORY = 'No history for this site';
const NO_SITE = 'This page has no site history';
const FAILED = 'History could not be loaded';

const hrefs = (rows) => rows.map((row) => row.href);
const rerun = (popup) => popup.evaluate(() => { document.dispatchEvent(new Event('DOMContentLoaded')); });
const messageHidden = (popup) => popup.$eval('#message', (node) => node.hidden && node.textContent === '');

// Waits for the message, then checks that it is visible and that no row is left.
async function expectMessage(harness, popup, text) {
  await popup.waitForFunction((wanted) => document.getElementById('message').innerText === wanted, { timeout: 10_000 }, text);
  assert.ok(await popup.$eval('#message', (node) => node.checkVisibility()));
  assert.deepEqual(await harness.readRows(popup), []);
}

test('only pages of exactly this site are listed, with www. treated as equal', async (t) => {
  const harness = await useHarness(t);
  const sites = {};
  for (const name of ['shop', 'notshop', 'www.shop', 'sub.shop', 'bücher']) {
    const page = await harness.browser.newPage();
    const url = await harness.visit(name, `/?see=${harness.sites.host('shop')}`, { page });
    sites[name] = { page, url };
  }
  const shop = [sites['www.shop'].url, sites.shop.url];
  for (const [name, { page, url }] of Object.entries(sites)) {
    const popup = await harness.openPopup(page);
    const rows = await harness.waitForRows(popup);
    assert.deepEqual(hrefs(rows), shop.includes(url) ? shop : [url], name);
    assert.deepEqual(harness.popupErrors(popup), []);
  }
});

test('pages of this site show even behind 600 newer pages of a subdomain', async (t) => {
  const harness = await useHarness(t);
  const own = await harness.visit('shop', '/own');
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  const newest = await popup.evaluate(async (host) => {
    for (let i = 0; i < 600; i++) await chrome.history.addUrl({ url: `http://docs.${host}/${i}` });
    return chrome.history.search({ text: host, startTime: 0, maxResults: 500 });
  }, harness.sites.host('shop'));
  assert.equal(newest.length, 500);
  assert.ok(!newest.some((item) => item.url === own));
  assert.deepEqual(hrefs(await harness.waitForRows(await harness.openPopup())), [own]);
});

test('a tab with no site shows a message and no error', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('shop', '/', { title: 'Shop' });
  const file = path.join(temporaryDirectory(), 'local.html');
  writeFileSync(file, '<title>Local file</title>');
  for (const url of ['about:blank', 'chrome://version/', pathToFileURL(file).href]) {
    await harness.page.goto(url);
    const popup = await harness.openPopup();
    await expectMessage(harness, popup, NO_SITE);
    assert.deepEqual(harness.popupErrors(popup), [], url);
  }
});

test('the message and the rows replace each other', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  assert.ok(await messageHidden(popup));

  await popup.evaluate((page) => chrome.history.deleteUrl({ url: page }), url);
  await rerun(popup);
  await expectMessage(harness, popup, NO_HISTORY);

  await popup.evaluate((page) => chrome.history.addUrl({ url: page }), url);
  await rerun(popup);
  assert.deepEqual(hrefs(await harness.waitForRows(popup)), [url]);
  assert.ok(await messageHidden(popup));

  await popup.evaluate(() => {
    chrome.history.search = async () => { throw new Error('search failed'); };
  });
  await rerun(popup);
  await expectMessage(harness, popup, FAILED);
  const errors = harness.popupErrors(popup);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /search failed/);
});

test('a tab without a readable address shows a message', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('shop', '/', { title: 'Shop' });
  for (const tabs of [[], [{}]]) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup);
    await popup.evaluateOnNewDocument((result) => { chrome.tabs.query = async () => result; }, tabs);
    await popup.reload();
    await expectMessage(harness, popup, NO_SITE);
    assert.deepEqual(harness.popupErrors(popup), []);
  }
});

test('the popup keeps its site when the tab moves to another one', async (t) => {
  const harness = await useHarness(t);
  const shop = await harness.visit('shop', '/', { title: 'Shop' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  await harness.visit('news', '/', { title: 'News' });
  assert.equal(await popup.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url), undefined);

  const added = harness.sites.page('shop', '/added');
  await popup.evaluate((url) => chrome.history.addUrl({ url }), added);
  await rerun(popup);
  assert.deepEqual(hrefs(await harness.waitForRows(popup, (rows) => rows.length === 2)), [added, shop]);
  await popup.type('#search', 'added');
  assert.deepEqual(hrefs(await harness.readRows(popup)), [added]);
  assert.ok(await messageHidden(popup));
  assert.deepEqual(harness.popupErrors(popup), []);
});
