// What the popup may read with `tabs` and with `activeTab`, then the popup working with `activeTab`.
import assert from 'node:assert/strict';

const AFTER = '7b098ee';
const BEFORE = '0ddd047';

const facts = (popup) => popup.evaluate(async () => {
  const manifest = chrome.runtime.getManifest();
  const tabs = await chrome.tabs.query({});
  return {
    permissions: manifest.permissions,
    warnings: await chrome.management.getPermissionWarningsByManifest(JSON.stringify(manifest)),
    urls: tabs.sort((a, b) => a.index - b.index).map((tab) => tab.url),
  };
});

const describe = ({ permissions, warnings, urls: [shop, news] }) => [
  `permissions: ${JSON.stringify(permissions)}`,
  `install warning: ${warnings.join('; ')}`,
  `tab the popup is opened on: ${shop ?? 'hidden'}`,
  `another open tab: ${news ?? 'hidden'}`,
].join('\n');

export default async function activeTab({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness({ extensionPath: extensionAt(AFTER) });
  const results = [];
  for (const harness of [before, after]) {
    await harness.visit('shop', '/', { title: 'Shop home' });
    await harness.visit('shop', '/cart', { title: 'Shopping cart' });
    let popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === 2);
    // Recorded before a second tab opens: a tab that returns to the front is recorded at window size, which is too wide.
    if (harness === after) {
      await clip([harness.page, popup], { caption: 'After: the real toolbar popup on shop.localhost, with activeTab instead of tabs. Opened by the recorder, not by a click or key press.', hold: 4 });
    }
    await harness.visit('news', '/', { title: 'News', page: await harness.browser.newPage() });
    popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === 2);
    results.push(await facts(popup));
  }
  const [old, now] = results;
  assert.deepEqual(now.permissions, ['activeTab', 'history']);
  assert.deepEqual(now.warnings, old.warnings);
  assert.deepEqual([old, now].map(({ urls }) => urls.map(Boolean)), [[true, true], [true, false]]);

  await after.closePopup();
  const report = await after.browser.newPage();
  await report.setViewport({ width: 600, height: 500 });
  await report.goto(after.sites.textPage('What the popup may read', `BEFORE (${BEFORE})\n${describe(old)}\n\nAFTER\n${describe(now)}`));
  await clip(report, { caption: 'The new manifest. The popup can no longer read tabs it was not opened on. The install warning is the same.', hold: 7 });

  await after.page.goto('about:blank');
  const blank = await after.openPopup();
  await blank.waitForFunction(() => document.getElementById('message').innerText === 'This page has no site history');
  assert.deepEqual(after.popupErrors(blank), []);
  await clip(blank, { caption: 'After: the popup on a blank tab (about:blank).' });
}
