import assert from 'node:assert/strict';

// The popup before and after deleting files that nothing uses.
export default async function unusedFilesRemoved({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt('origin/main') });
  const after = await startHarness();
  const titles = ['New order', 'Shopping cart', 'Shop home'];

  // Each page is visited in both at once, so that both popups show the same minute.
  for (const title of titles.toReversed()) {
    await Promise.all([before, after].map((harness) => harness.visit('shop', `/${title.toLowerCase().replace(' ', '-')}`, { title })));
  }

  const popups = [];
  for (const [name, harness] of [['Before', before], ['After', after]]) {
    const popup = await harness.openPopup();
    const rows = await harness.waitForRows(popup, (all) => all.length === titles.length);
    assert.deepEqual(rows.map((row) => titles.find((title) => row.text.includes(title))), titles);
    assert.deepEqual(harness.popupErrors(popup), []);
    popups.push(popup);
    await clip([harness.page, popup], { caption: `${name}: the real toolbar popup on shop.localhost, ${name === 'Before' ? 'with' : 'without'} the unused files.` });
  }
  await clip(popups, { caption: 'Before (left) and after (right): the popup is unchanged.', hold: 4 });
}
