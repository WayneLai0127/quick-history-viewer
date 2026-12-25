import assert from 'node:assert/strict';

const BEFORE = 'c623227';

const facts = (popup) => popup.evaluate(async () => {
  const { name, action, icons } = chrome.runtime.getManifest();
  const sizes = [];
  for (const file of Object.values(icons)) {
    const image = new Image();
    image.src = chrome.runtime.getURL(file);
    await image.decode();
    sizes.push(`${image.naturalWidth}x${image.naturalHeight}`);
  }
  return {
    commands: await chrome.commands.getAll(),
    text: `name: ${name}\ntooltip: ${action.default_title}\nicons: ${sizes.join(', ')}`,
  };
});

const describe = ({ commands, text }) =>
  `chrome.commands.getAll():\n${commands.map(({ name, shortcut }) => `  ${name}: ${shortcut || 'no key'}`).join('\n')}\n${text}`;

// The commands, name and icons Chrome reports, then the popup logic run twice.
export default async function shortcutNameIcons({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  const pair = [before, after];

  const [old, now] = [await facts(await before.openPopup()), await facts(await after.openPopup())];
  assert.deepEqual(now.commands.map(({ name }) => name), ['_execute_action']);
  assert.ok(now.commands[0].shortcut);
  await after.closePopup();
  await after.page.goto(after.sites.textPage('What Chrome reports', `BEFORE (${BEFORE})\n${describe(old)}\n\nAFTER\n${describe(now)}`));
  await clip(after.page, { caption: 'Alt+1 now belongs to _execute_action, which opens the popup. The physical key press is not recorded.', hold: 6 });

  // Each page is visited in both at once, so that both popups show the same minute.
  for (const title of ['Shop home', 'Shopping cart', 'New order']) {
    await Promise.all(pair.map((harness) => harness.visit('shop', `/${title.toLowerCase().replace(' ', '-')}`, { title })));
  }

  const popups = [];
  for (const harness of pair) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === 3);
    popups.push(popup);
  }
  await clip([after.page, popups[1]], { caption: 'After: the real toolbar popup on shop.localhost, opened by the recorder, not by a key press.' });

  await clip(popups, { caption: 'Popup logic run a second time. Before (left): rows are repeated. After (right): rows are replaced.', hold: 4 }, async () => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await Promise.all(popups.map((popup) => popup.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')))));
    await before.waitForRows(popups[0], (rows) => rows.length === 9);
  });
  assert.equal((await after.readRows(popups[1])).length, 3);
}
