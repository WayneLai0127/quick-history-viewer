// The number of visits on each row, and sorting by it.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = 'c569906';
const VISITS = [
  ['shop', 'Size guide'], ['shop', 'Shopping cart'], ['news', 'Weather today'], ['shop', 'Size guide'], ['news', 'Storm warning'],
  ['shop', 'Shopping cart'], ['news', 'Weather today'], ['shop', 'Size guide'], ['news', 'Storm warning'], ['news', 'Weather today'],
  ['shop', 'Blue running shoes'], ['news', 'Weather today'], ['shop', 'Red rain jacket'],
];

const visitAll = async (harness) => {
  for (const [name, title] of VISITS) await harness.visit(name, `/${title.toLowerCase().replaceAll(' ', '-')}`, { title });
};

export default async function visitsSort({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  await Promise.all([before, after].map(visitAll));
  const popups = [];
  for (const harness of [before, after]) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === 4);
    popups.push(popup);
  }
  const [, popup] = popups;
  const read = async () => (await after.readRows(popup)).map((row) => {
    const [title, details] = row.text.split('\n');
    return `${title}, ${details.split(' · ')[1]}`;
  });
  await wait(500); // the window follows its content
  await clip(popups, { caption: `Left: before (${BEFORE}). Right: after. Each row shows how often the page was visited, and the list can be sorted.`, hold: 4 });

  const recent = ['Red rain jacket, 1 visit', 'Blue running shoes, 1 visit', 'Size guide, 3 visits', 'Shopping cart, 2 visits'];
  assert.deepEqual(await read(), recent);
  await clip(popup, { caption: '"Most visited" puts the page with three visits first. "Recent" brings the old order back.', hold: 1 }, async () => {
    await wait(700);
    await popup.click('#visited');
    await wait(2500);
    assert.deepEqual(await read(), ['Size guide, 3 visits', 'Shopping cart, 2 visits', ...recent.slice(0, 2)]);
    await popup.click('#recent');
    await wait(1500);
    assert.deepEqual(await read(), recent);
  });

  await clip(popup, { caption: 'It works together with "All sites" and the search.', hold: 2 }, async () => {
    await popup.click('#visited');
    await popup.click('#all');
    await wait(2500);
    assert.deepEqual((await read()).slice(0, 2), ['Weather today, 4 visits', 'Size guide, 3 visits']);
    await popup.click('#search');
    await popup.keyboard.type('ing', { delay: 200 });
    await wait(500);
    assert.deepEqual(await read(), ['Storm warning, 2 visits', 'Shopping cart, 2 visits', 'Blue running shoes, 1 visit']);
  });

  await clip(popup, { caption: 'The same in dark mode (emulated).', hold: 2 }, async () => {
    await popup.click('#search', { count: 3 });
    await popup.keyboard.press('Backspace');
    await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  });
  assert.deepEqual(after.popupErrors(popup), []);
}
