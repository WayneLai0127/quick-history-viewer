// Searching the history of a site from the popup.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = '98c23e2';
const TITLES = ['Blue running shoes', 'Help and contact', 'Your orders', 'Waterproof boots', 'Spring sale'];

async function visitAll(harness) {
  await harness.visit('shop', '/jackets/red', { title: 'Red rain jacket' });
  await harness.visit('shop', '/jackets/size-guide', { title: 'Which size do I need?' });
  for (let n = 1; n <= 21; n++) await harness.visit('shop', `/page/${n}`, { title: `${TITLES[n % TITLES.length]} (${n})` });
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
}

export default async function search({ startHarness, clip, extensionAt }) {
  const pair = [await startHarness({ extensionPath: extensionAt(BEFORE) }), await startHarness()];
  await Promise.all(pair.map(visitAll));
  const popups = [];
  for (const harness of pair) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === 20);
    popups.push(popup);
  }
  const [, after] = pair;
  const [, popup] = popups;
  await wait(500); // the window follows its content
  await clip(popups, { caption: `Left: before (${BEFORE}). Right: after, with a search field that is focused when the popup opens. Same 24 visits.`, hold: 4 });

  const titles = async () => (await after.readRows(popup)).map((row) => row.text.split('\n')[0]);
  const type = (text) => popup.keyboard.type(text, { delay: 180 });
  const clear = async () => {
    await popup.click('#search', { count: 3 });
    await wait(400);
    await popup.keyboard.press('Backspace');
  };

  const all = await titles();
  assert.ok(!all.includes('Red rain jacket'));
  await clip(popup, { caption: 'Typing "jacket" finds the two oldest pages, which were not among the 20 listed. One matches by its address only.', hold: 3 }, async () => {
    await wait(800);
    await type('jacket');
  });
  assert.deepEqual(await titles(), ['Which size do I need?', 'Red rain jacket']);

  await clip(popup, { caption: 'A second word narrows it further. Capital letters make no difference.', hold: 3 }, () => type(' RED'));
  assert.deepEqual(await titles(), ['Red rain jacket']);

  await clip(popup, { caption: 'Clearing the field restores the list.', hold: 3 }, async () => {
    await wait(500);
    await clear();
  });
  assert.deepEqual(await titles(), all);

  await clip(popup, { caption: 'No match gives a message. Typed HTML is only text. Then the same in dark mode (emulated).', hold: 2 }, async () => {
    await type('<b>hat</b>');
    await wait(1500);
    await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await wait(1500);
    await clear();
  });
  assert.deepEqual(await titles(), all);
  assert.deepEqual(after.popupErrors(popup), []);
}
