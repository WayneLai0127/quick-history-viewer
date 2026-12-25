// Saving the listed pages as a CSV or JSON file.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const BEFORE = '136b4a3';
const PAGES = [['/tables', '=1+1 and other tables'], ['/quotes', 'He said "hi", ok'], ['/jacket', '春のジャケット']];

export default async function exportFiles({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  await Promise.all([before, after].map(async (harness) => {
    await harness.visit('news', '/', { title: 'News of today' });
    for (const [path, title] of PAGES) await harness.visit('shop', path, { title });
  }));
  const popups = [];
  for (const harness of [before, after]) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === PAGES.length);
    popups.push(popup);
  }
  const [, popup] = popups;
  await wait(500); // the window follows its content
  await clip(popups, { caption: `Left: before (${BEFORE}). Right: after. Two buttons save the listed pages.`, hold: 3 });

  // Shows a click on camera, then the saved file beside the popup.
  async function save(button, caption, result) {
    let file;
    await clip([after.page, popup], { caption: caption, hold: 1 }, async () => {
      await wait(700);
      await popup.hover(button);
      await wait(700);
      file = await after.download(() => popup.click(button));
    });
    await after.page.goto(after.sites.textPage(file.name, file.text));
    await clip([after.page, popup], { caption: `The saved ${file.name}, shown on a local page. ${result}`, hold: 6 });
    return file.text;
  }

  const titles = PAGES.map(([, title]) => title).toReversed();
  const json = JSON.parse(await save('#export-json', 'A click on JSON saves a file.', 'It holds the three listed pages, with times in UTC.'));
  assert.deepEqual(json.map((record) => record.title), titles);
  const csv = await save('#export-csv', 'A click on CSV saves the same pages for a spreadsheet.', 'The title that looks like a formula starts with an apostrophe.');
  assert.ok(csv.includes('"\'=1+1 and other tables"') && csv.includes('"He said ""hi"", ok"'));

  await clip(popup, { caption: 'With nothing listed there is nothing to export. A search also narrows the file.', hold: 1 }, async () => {
    await popup.click('#search');
    await popup.keyboard.type('zzz', { delay: 200 });
    await wait(1500);
    assert.ok(await popup.$eval('#export-csv', (node) => node.disabled));
    await popup.click('#search', { count: 3 });
    await popup.keyboard.type('jacket', { delay: 150 });
    await wait(1000);
    const file = await after.download(() => popup.click('#export-json'));
    assert.deepEqual(JSON.parse(file.text).map((record) => record.title), ['春のジャケット']);
  });
  await clip(popup, { caption: 'The same in dark mode (emulated).', hold: 2 }, () =>
    popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]));
  assert.deepEqual(after.popupErrors(popup), []);
}
