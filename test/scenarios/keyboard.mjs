// Using the popup with the keyboard alone.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = '09a96fb';
const TITLES = ['Size guide', 'Blue running shoes', 'Red rain jacket', 'Hiking shoes', 'Shopping cart'];
const visitAll = async (harness) => {
  for (let n = 1; n <= 15; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  for (const title of TITLES) await harness.visit('shop', `/${title.toLowerCase().replaceAll(' ', '-')}`, { title });
};

export default async function keyboard({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  await Promise.all([before, after].map(visitAll));
  const popup = await after.openPopup();
  await after.waitForRows(popup, (rows) => rows.length === 20);
  await wait(500); // the window follows its content

  const press = async (key, pause = 1100) => {
    await popup.keyboard.press(key);
    await wait(pause);
  };
  const focused = () => popup.evaluate(() => document.activeElement.id || document.activeElement.textContent);

  await clip([after.page, popup], { caption: 'Keys only, no mouse. The recorder opened the popup. Typing "shoes" filters at once.', hold: 1 }, async () => {
    await wait(800);
    await popup.keyboard.type('shoes', { delay: 200 });
  });
  await clip([after.page, popup], { caption: 'Down arrow twice: the focus moves from the search field to the second row.', hold: 1 }, async () => {
    await press('ArrowDown');
    await press('ArrowDown');
    assert.equal(await focused(), 'Blue running shoes');
  });
  await clip([after.page, popup], { caption: 'Up arrow twice goes back to the search field. Then Down arrow again.', hold: 1 }, async () => {
    await press('ArrowUp');
    await press('ArrowUp');
    assert.equal(await focused(), 'search');
    await press('ArrowDown');
  });
  await clip([after.page, popup], { caption: 'Escape on a row clears the search and returns to the field. The popup stays open.', hold: 2 }, async () => {
    await wait(500);
    await after.pressEscape(popup);
    await wait(300);
    assert.deepEqual([await focused(), await popup.$eval('#search', (node) => node.value)], ['search', '']);
  });
  await clip([after.page, popup], { caption: 'Tab, then Right arrow: "Most visited". Tab reaches the export buttons and the rows.', hold: 1 }, async () => {
    await press('Tab');
    await press('ArrowRight');
    assert.ok(await popup.$eval('#visited', (node) => node.checked));
    for (let n = 0; n < 3; n++) await press('Tab', 800);
    assert.equal(await focused(), 'Shopping cart');
  });

  const opened = await after.waitForNewPage(() => popup.keyboard.press('Enter'));
  await opened.waitForFunction(() => document.title === 'Shopping cart');
  await opened.setViewport({ width: 600, height: 500 });
  await clip(opened, { caption: 'Enter opens the focused row in a new tab.', hold: 3 });

  const again = await after.openPopup();
  const old = await before.openPopup();
  await Promise.all([after.waitForRows(again), before.waitForRows(old)]);
  await wait(500);
  const both = [old, again];
  await clip(both, { caption: `Left: before (${BEFORE}). Right: after. Scrolled down, then "Most visited": the list now starts at the top.`, hold: 3 }, async () => {
    await Promise.all(both.map((page) => page.evaluate(() => scrollTo({ top: 400, behavior: 'smooth' }))));
    await wait(1500);
    await Promise.all(both.map((page) => page.click('#visited')));
    await wait(300);
    assert.deepEqual(await Promise.all(both.map((page) => page.evaluate(() => scrollY))), [400, 0]);
  });

  const status = await again.$eval('#message', (node) => `role="${node.role}", text "${node.textContent}"`);
  await again.focus('#search');
  await again.keyboard.type('shoes');
  const filtered = await again.$eval('#message', (node) => node.textContent);
  assert.equal(filtered, '2 pages listed');
  const link = await again.$eval('#rows a', (node) => `name "${node.textContent}", description "${node.ariaDescription}"`);
  await after.page.bringToFront();
  await after.page.goto(after.sites.textPage('What screen readers get', `Read from the popup.\n\nStatus, announced when it changes:\n  ${status}\n\nAfter typing "shoes":\n  text "${filtered}"\n\nFirst link:\n  ${link}`));
  await clip(after.page, { caption: 'The number of listed pages is announced to screen readers, not shown. No screen reader was run.', hold: 5 });
}
