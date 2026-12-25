// The layout before and after the refresh, then dark mode.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { extensionWithWideScrollbar } from '../harness/index.mjs';

const AFTER = '98c23e2';
const BEFORE = '0ddd047';
const LONG_TITLE = 'Spring jackets, waterproof boots and everything else you need for a long walk in the rain';
const TITLES = ['Shop home', 'Blue running shoes, size 42', 'Help and contact', 'Search results for "jackets"', 'Your orders'];

async function visitAll(harness) {
  for (let n = 1; n <= 17; n++) await harness.visit('shop', `/page/${n}`, { title: `${TITLES[n % TITLES.length]} (${n})` });
  await harness.visit('shop', '/untitled/a-long-address/that-has/no-title', { title: '' });
  await harness.visit('shop', '/long', { title: LONG_TITLE });
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
}

async function openPopup(harness) {
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === 20);
  await wait(500); // the window follows its content
  return popup;
}

const useScheme = (popups, value) =>
  Promise.all(popups.map((popup) => popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }])));

async function scroll(popup) {
  for (let step = 0; step < 8; step++) {
    await popup.evaluate(() => scrollBy({ top: 100, behavior: 'smooth' }));
    await wait(350);
  }
}

export default async function layoutDark({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness({ extensionPath: extensionAt(AFTER) });
  await Promise.all([before, after].map(visitAll));
  const popups = [await openPopup(before), await openPopup(after)];
  const [, popup] = popups;
  await useScheme(popups, 'light');

  const sides = `Left: before (${BEFORE}). Right: after.`;
  await clip(popups, { caption: `${sides} Same 20 visits. Titles stay on one line, and the popup is 360px wide.`, hold: 4 });
  await clip(popups, { caption: `${sides} The colour scheme switches to dark (emulated). Only the new popup follows.`, hold: 3 }, async () => {
    await wait(1500);
    await useScheme(popups, 'dark');
  });
  assert.equal(await popup.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), true);

  for (const scheme of ['light', 'dark']) {
    await useScheme([popup], scheme);
    await popup.evaluate(() => scrollTo(0, 0));
    await clip(popup, { caption: `After, ${scheme}: the pointer moves over the rows, then all 20 rows scroll under the heading.`, hold: 1 }, async () => {
      for (const row of [1, 2, 3, 2]) {
        await popup.hover(`#rows li:nth-child(${row}) .time`);
        await wait(500);
      }
      await popup.mouse.move(200, 20);
      await scroll(popup);
    });
  }

  await popup.evaluate(() => scrollTo(0, 0));
  await popup.focus('#rows li:last-child a');
  await clip(popup, { caption: 'After: moving up from the last row with the keyboard. The focused row is never under the heading.', hold: 1 }, async () => {
    await popup.keyboard.down('Shift');
    for (let step = 0; step < 14; step++) {
      await popup.keyboard.press('Tab');
      await wait(200);
    }
    await popup.keyboard.up('Shift');
  });

  await after.page.goto('about:blank');
  const message = await after.openPopup();
  await message.waitForFunction(() => document.getElementById('message').innerText === 'This page has no site history');
  await useScheme([message], 'light');
  await clip(message, { caption: 'After: a message, opened on a blank tab. Light, then dark.', hold: 2 }, async () => {
    await wait(2000);
    await useScheme([message], 'dark');
  });

  const wide = await startHarness({ extensionPath: extensionWithWideScrollbar(), scrollbars: true });
  await visitAll(wide);
  const widePopup = await openPopup(wide);
  await useScheme([widePopup], 'light');
  await clip(widePopup, { caption: 'After, with a scrollbar that takes space, as on Windows (added by the recorder). Nothing scrolls sideways.' }, () => scroll(widePopup));
}
