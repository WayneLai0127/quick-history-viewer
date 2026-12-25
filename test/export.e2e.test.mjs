import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseCsv } from './harness/csv.mjs';
import { repoRoot } from './harness/extension.mjs';
import { useHarness } from './harness/index.mjs';

const CSV = '#export-csv';
const JSON_BUTTON = '#export-json';
const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];

const disabled = (popup) => popup.$$eval('.export button', (all) => all.map((button) => button.disabled));
const waitForMessage = (popup, text) =>
  popup.waitForFunction((wanted) => document.getElementById('message').textContent === wanted, { timeout: 10_000 }, text);

// What the file must hold: the listed rows in their order, with the values that Chrome recorded.
async function expected(harness, popup) {
  const recorded = new Map((await harness.history(popup)).map((item) => [item.url, item]));
  return (await harness.readRows(popup)).map(({ href }) => {
    const { title, url, lastVisitTime, visitCount } = recorded.get(href);
    return { title, url, lastVisit: new Date(lastVisitTime).toISOString(), visits: visitCount };
  });
}

async function readJson(harness, popup) {
  const { name, bytes, text } = await harness.download(() => popup.click(JSON_BUTTON));
  assert.equal(name, 'history.json');
  assert.notDeepEqual([...bytes.subarray(0, 3)], BYTE_ORDER_MARK);
  return JSON.parse(text);
}

async function readCsv(harness, action) {
  const { name, bytes } = await harness.download(action);
  assert.equal(name, 'history.csv');
  assert.deepEqual([...bytes.subarray(0, 3)], BYTE_ORDER_MARK);
  const [header, ...rows] = parseCsv(bytes.subarray(3).toString('utf8'));
  assert.deepEqual(header, ['title', 'url', 'lastVisit', 'visits']);
  return rows;
}

const asCells = (records) => records.map(({ title, url, lastVisit, visits }) => [title === '=1+1' ? "'=1+1" : title, url, lastVisit, String(visits)]);

test('both files hold exactly the listed rows', async (t) => {
  const harness = await useHarness(t);
  for (let n = 1; n <= 18; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  await harness.visit('news', '/', { title: 'News' });
  await harness.visit('shop', '/a,b?x=1,2', { title: 'He said "hi", ok' });
  await harness.visit('shop', '/formula', { title: '=1+1' });
  await harness.visit('shop', '/untitled', { title: '' });
  await harness.visit('shop', '/item/9', { title: 'Item 9' });
  await harness.visit('shop', '/jacket', { title: '春のジャケット' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === 20);

  const recent = await expected(harness, popup); // 22 pages of the site were visited
  assert.equal(recent.length, 20);
  assert.ok(['He said "hi", ok', '=1+1', '', '春のジャケット'].every((title) => recent.some((record) => record.title === title)));
  assert.deepEqual(await readJson(harness, popup), recent);
  assert.deepEqual(await readCsv(harness, () => popup.click(CSV)), asCells(recent));

  await popup.click('#visited');
  const visited = await expected(harness, popup);
  assert.equal(visited[0].visits, 2);
  assert.notDeepEqual(visited, recent);
  assert.deepEqual(await readJson(harness, popup), visited);

  await popup.click('#all');
  await popup.type('#search', 'new');
  await harness.waitForRows(popup, (rows) => rows.length === 1);
  const [news] = await expected(harness, popup);
  assert.equal(news.title, 'News');
  assert.deepEqual(await readCsv(harness, () => popup.click(CSV)), asCells([news]));
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('export is only possible while rows are listed', async (t) => {
  assert.equal(readFileSync(path.join(repoRoot, 'popup.html'), 'utf8').match(/<button [^>]*id="export-[^>]* disabled>/g).length, 2);

  const harness = await useHarness(t);
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  assert.deepEqual(await disabled(popup), [false, false]);

  await popup.type('#search', 'zzz');
  await waitForMessage(popup, 'No matching pages');
  assert.deepEqual(await disabled(popup), [true, true]);
  for (let n = 0; n < 3; n++) await popup.keyboard.press('Backspace');
  await harness.waitForRows(popup);
  assert.deepEqual(await disabled(popup), [false, false]);

  await popup.evaluate(() => {
    chrome.history.search = () => new Promise((resolve, reject) => { window.fail = () => reject(new Error('search failed')); });
  });
  await popup.click('#all');
  await waitForMessage(popup, 'Loading…');
  assert.deepEqual(await disabled(popup), [true, true]);
  await popup.evaluate(() => window.fail());
  await waitForMessage(popup, 'History could not be loaded');
  assert.deepEqual(await disabled(popup), [true, true]);
});

test('the file is complete when the popup closes right after the click', async (t) => {
  const harness = await useHarness(t);
  const url = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  const closed = new Promise((resolve) => popup.once('close', resolve));
  const rows = await readCsv(harness, async () => {
    await popup.evaluate((button) => {
      document.querySelector(button).click();
      window.close();
    }, CSV).catch(() => {}); // the page is gone before it can answer
    await closed;
  });
  assert.deepEqual(rows.map((row) => row[1]), [url]);
});
