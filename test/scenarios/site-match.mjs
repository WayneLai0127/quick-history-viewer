// Which pages the popup lists, before and after matching the site exactly, and what it shows when there are none.
import assert from 'node:assert/strict';
import { ROW_SELECTOR } from '../harness/index.mjs';

const AFTER = '0ddd047';
const BEFORE = '8bbb6f9';
const SIDES = `Left: before (${BEFORE}). Right: after.`;

// Outlines the rows of other sites, and returns the title of every row.
const inspect = (popup, ownHosts) => popup.$$eval(ROW_SELECTOR, (rows, own) => rows.map((row) => {
  const link = row.querySelector('a');
  if (!own.includes(new URL(link.href).host)) {
    row.style.outline = '3px solid #dc2626';
    row.style.outlineOffset = '-3px';
  }
  return link.textContent;
}), ownHosts);

const messageOf = (popup) => popup.evaluate(() => document.getElementById('message')?.innerText);

export default async function siteMatch({ startHarness, clip, extensionAt }) {
  const pair = [await startHarness({ extensionPath: extensionAt(BEFORE) }), await startHarness({ extensionPath: extensionAt(AFTER) })];
  const both = (action) => Promise.all(pair.map(action));
  const visit = (name, path, title) => both((harness) => harness.visit(name, path, { title }));

  // Opens both popups and returns the titles they list.
  async function open(names, [before, after]) {
    const popups = [];
    const titles = [];
    for (const [i, harness] of pair.entries()) {
      const popup = await harness.openPopup();
      const count = [before, after][i];
      if (count) await harness.waitForRows(popup, (rows) => rows.length === count);
      popups.push(popup);
      titles.push(await inspect(popup, names.map((name) => harness.sites.host(name))));
    }
    return { popups, titles };
  }

  for (const [name, title] of [['docs', 'Docs mention shop'], ['notshop', 'Not shop'], ['sub.shop', 'Subdomain'], ['www.shop', 'Shop with www'], ['shop', 'Shop home']]) {
    await both((harness) => harness.visit(name, `/?see=${harness.sites.host('shop')}`, { title }));
  }
  const shop = ['shop', 'www.shop'];
  const own = ['Shop home', 'Shop with www'];
  const mixed = await open(shop, [5, 2]);
  assert.deepEqual(mixed.titles, [[...own, 'Subdomain', 'Not shop', 'Docs mention shop'], own]);
  await clip(mixed.popups, { caption: `${SIDES} Opened on shop.localhost. Pages of other sites were listed because their address mentions it (red outline added by the recorder).`, hold: 5 });

  await visit('blog', '/', 'Blog home');
  await both(async (harness) => {
    const popup = await harness.openPopup();
    await popup.evaluate(async (host) => {
      for (let i = 1; i <= 25; i++) await chrome.history.addUrl({ url: `http://docs.${host}/${i}` });
    }, harness.sites.host('blog'));
  });
  const crowded = await open(['blog'], [20, 1]);
  assert.ok(!crowded.titles[0].includes('Blog home'));
  assert.deepEqual(crowded.titles[1], ['Blog home']);
  await clip(crowded.popups, { caption: `${SIDES} Opened on blog.localhost, after 25 newer pages of docs.blog.localhost. They crowded out the blog itself.`, hold: 5 });

  const cleared = await visit('news', '/', 'News home');
  await both(async (harness) => {
    const popup = await harness.openPopup();
    await popup.evaluate((url) => chrome.history.deleteUrl({ url }), cleared[pair.indexOf(harness)]);
  });
  const none = await open(['news'], [0, 0]);
  await none.popups[1].waitForFunction(() => document.getElementById('message').innerText === 'No history for this site');
  assert.deepEqual(none.titles, [[], []]);
  await clip(none.popups, { caption: `${SIDES} Opened on news.localhost, whose history was deleted.` });

  await both((harness) => harness.page.goto('about:blank'));
  const blank = await open([], [0, 0]);
  await blank.popups[1].waitForFunction(() => document.getElementById('message').innerText === 'This page has no site history');
  assert.deepEqual(blank.titles, [[], []]);
  assert.equal(await messageOf(blank.popups[0]), undefined);
  assert.equal(pair[0].popupErrors(blank.popups[0]).length, 1);
  assert.deepEqual(pair[1].popupErrors(blank.popups[1]), []);
  await clip(blank.popups, { caption: `${SIDES} Opened on a blank tab (about:blank). Before, the popup stayed empty and logged an error.`, hold: 4 });
}
