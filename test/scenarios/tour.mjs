// A tour of the main features the README names.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const PAGES = [['Returns and refunds', 1], ['Size guide', 2], ['Red rain jacket', 1], ['Trail running shoes', 5], ['Blue running shoes', 3], ['Shopping cart', 2]];

export default async function tour({ startHarness, clip }) {
  const harness = await startHarness();
  await harness.visit('news', '/', { title: 'News of today' });
  await harness.visit('docs', '/export', { title: 'How to export a table' });
  for (const [title, visits] of PAGES) {
    for (let n = 0; n < visits; n++) await harness.visit('shop', `/${title.toLowerCase().replaceAll(' ', '-')}`, { title });
  }
  const popup = await harness.openPopup();
  const titles = () => popup.$$eval('#rows a', (links) => links.map((link) => link.textContent));
  const both = [harness.page, popup];
  await harness.waitForRows(popup, (rows) => rows.length === PAGES.length);
  await wait(500); // the window follows its content
  assert.equal((await titles())[0], 'Shopping cart');

  await clip(both, { caption: 'Quick History Viewer 2.0.0: the pages visited on this site, with local time and number of visits.', hold: 4 });

  await clip(both, { caption: 'Search: every word must be in the title or the address. Escape clears it.', hold: 1 }, async () => {
    await wait(500);
    await popup.keyboard.type('shoes blue', { delay: 150 });
    await wait(1500);
    assert.deepEqual(await titles(), ['Blue running shoes']);
    await harness.pressEscape(popup);
    await wait(300);
    assert.equal((await titles()).length, PAGES.length);
  });

  await clip(both, { caption: 'Most visited puts the page with the most visits first.', hold: 2 }, async () => {
    await wait(700);
    await popup.click('#visited');
    await wait(300);
    assert.equal((await titles())[0], 'Trail running shoes');
  });

  await clip(both, { caption: 'All sites lists the pages of every site and names the site.', hold: 3 }, async () => {
    await wait(500);
    await popup.click('#recent');
    await popup.click('#all');
    await harness.waitForRows(popup, (rows) => rows.length === PAGES.length + 2);
  });

  let file;
  await clip(both, { caption: 'Back to this site. Export saves the listed pages as CSV or JSON.', hold: 1 }, async () => {
    await popup.click('#site');
    await harness.waitForRows(popup, (rows) => rows.length === PAGES.length);
    await wait(1000);
    await popup.hover('#export-csv');
    await wait(500);
    file = await harness.download(() => popup.click('#export-csv'));
  });
  assert.equal(file.name, 'history.csv');
  await harness.page.goto(harness.sites.textPage(file.name, file.text));
  await clip(both, { caption: `The saved ${file.name}, shown on a local page.`, hold: 4 });

  await clip(both, { caption: 'Dark mode follows the system (emulated here).', hold: 3 }, async () => {
    await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    assert.equal(await popup.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(31, 33, 37)');
  });
  await popup.emulateMediaFeatures([]);

  await clip(both, { caption: 'Keys: Down moves from the search field to the pages, Enter opens the focused page.', hold: 1 }, async () => {
    await popup.focus('#search');
    for (let n = 0; n < 2; n++) {
      await wait(800);
      await popup.keyboard.press('ArrowDown');
    }
  });
  const opened = await harness.waitForNewPage(() => popup.keyboard.press('Enter'));
  await opened.waitForFunction(() => document.title === 'Blue running shoes');
  await opened.setViewport({ width: 600, height: 500 });
  await clip(opened, { caption: 'The page is open in a new tab.', hold: 2 });

  const blank = await harness.openPopup(await harness.browser.newPage());
  await harness.waitForRows(blank);
  assert.ok(await blank.$eval('#site', (node) => node.disabled));
  await wait(500);
  await clip(blank, { caption: 'Opened on a blank tab, which has no site, the popup lists all sites.', hold: 3 });
  assert.deepEqual([...harness.popupErrors(popup), ...harness.popupErrors(blank)], []);
}
