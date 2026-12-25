// The time of a visit in the popup, before and after the fix.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { showsLocalTime } from '../harness/index.mjs';

const BEFORE = 'c08e904';
const TITLE = 'Shopping cart';

export default async function localTime({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  const both = [before, after];
  const visitBoth = (path, title) => Promise.all(both.map((harness) => harness.visit('shop', path, { title })));
  for (const { page } of both) await page.setViewport({ width: 340, height: 360 });

  // Start early in a minute, so that both visits and the clip share it.
  const seconds = new Date().getSeconds();
  if (seconds > 30) await wait((61 - seconds) * 1000);

  await visitBoth('/', 'Shop home');
  await clip(after.page, { caption: 'A visit on camera. The page shows its own local time, on a 24-hour clock.' }, async () => {
    await wait(1000);
    await visitBoth('/cart', TITLE);
  });

  const popups = [];
  const times = [];
  for (const harness of both) {
    const popup = await harness.openPopup();
    const rows = await harness.waitForRows(popup, (all) => all.length === 2);
    const [{ lastVisitTime }] = (await harness.history(popup)).filter(({ title }) => title === TITLE);
    const text = rows.find((row) => row.text.includes(TITLE)).text.replace(TITLE, '');
    assert.equal(showsLocalTime(text, lastVisitTime, 'America/New_York'), harness === after, text);
    popups.push(popup);
    times.push(Math.floor(lastVisitTime / 60_000));
  }
  assert.equal(times[0], times[1], 'The visits crossed a minute. Record again');
  await clip([after.page, ...popups], {
    caption: `Same visit. Middle: before (${BEFORE}), wrong time. Right: after, the same local time as the page.`,
    hold: 5,
  });

  // Real visits are always now, so other dates come from the shipped module, run inside the popup.
  const lines = await popups[1].evaluate(async () => {
    const { formatVisitTime } = await import(chrome.runtime.getURL('lib/time.js'));
    const now = Date.parse('2026-12-25T12:00:00Z');
    return [
      ['Last year, New York', '2025-12-25T17:05:00Z', 'America/New_York'],
      ['Just after midnight, Kiritimati', '2026-12-25T10:30:00Z', 'Pacific/Kiritimati'],
      ['The same moment, Pago Pago', '2026-12-25T10:30:00Z', 'Pacific/Pago_Pago'],
      ['Half-hour zone, Kolkata', '2026-12-25T03:05:00Z', 'Asia/Kolkata'],
    ].map(([name, time, timeZone]) => `${name}\n  ${time}  ->  ${formatVisitTime(Date.parse(time), { now, timeZone })}`);
  });
  await after.page.setViewport({ width: 700, height: 360 });
  await after.page.goto(after.sites.textPage('Other dates, formatted by the popup\'s own code', `Current date taken as 25 December 2026.\n\n${lines.join('\n')}`));
  await clip(after.page, { caption: 'The year appears only when it is not the current year.', hold: 5 });
}
