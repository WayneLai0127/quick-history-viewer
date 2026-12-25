// Switching between the history of this site and of all sites.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = '0584cea';
const PAGES = [
  ['shop', 'Red rain jacket'], ['news', 'Weather today'], ['news', 'Storm warning for the coast'], ['shop', 'Blue running shoes'],
  ['recipes', 'Pumpkin soup'], ['recipes', 'Bread without kneading'], ['maps', 'Route to the lake'], ['shop', 'Shopping cart'],
];

const visitAll = async (harness) => {
  for (const [name, title] of PAGES) await harness.visit(name, `/${title.toLowerCase().replaceAll(' ', '-')}`, { title });
};

async function openPopup(harness, count) {
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === count);
  await wait(500); // the window follows its content
  return popup;
}

export default async function allSites({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  await Promise.all([before, after].map(visitAll));
  const popup = await openPopup(after, 3);
  await clip([await openPopup(before, 3), popup], { caption: `Left: before (${BEFORE}). Right: after, opened on shop.localhost. "This site" is chosen.`, hold: 3 });

  const titles = async () => (await after.readRows(popup)).map((row) => row.text.split('\n')[0]);
  const own = await titles();
  await clip(popup, { caption: '"All sites" lists the newest pages of every site, each with its site. "This site" brings the list back.', hold: 1 }, async () => {
    await wait(700);
    await popup.click('#all');
    await wait(2500);
    assert.deepEqual(await titles(), PAGES.map(([, title]) => title).toReversed());
    await popup.click('#site');
    await wait(1500);
    assert.deepEqual(await titles(), own);
  });

  await clip(popup, { caption: 'The search stays in place when the choice changes, and applies to it.', hold: 1 }, async () => {
    await popup.click('#search');
    await popup.keyboard.type('ro', { delay: 200 });
    await wait(1500);
    assert.deepEqual(await titles(), []);
    await popup.click('#all');
    await wait(2500);
    assert.deepEqual(await titles(), ['Route to the lake']);
  });
  assert.deepEqual(after.popupErrors(popup), []);

  await Promise.all([before, after].map((harness) => harness.page.goto('about:blank')));
  const blank = [await openPopup(before, 0), await openPopup(after, PAGES.length)];
  await clip(blank, { caption: `Opened on a blank tab. Left: before (${BEFORE}). Right: after. "All sites" is chosen, and "This site" cannot be.`, hold: 4 });
  await clip(blank[1], { caption: 'The same in dark mode (emulated).', hold: 2 }, () =>
    blank[1].emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]));
  assert.deepEqual(after.popupErrors(blank[1]), []);
}
