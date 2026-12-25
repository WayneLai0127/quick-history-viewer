import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { contrast } from './harness/contrast.mjs';
import { useHarness } from './harness/index.mjs';

const TITLES = ['Orders', 'Blue shoes', 'Red shoes', 'Shopping cart'];

async function openShop(t, extra = 0) {
  const harness = await useHarness(t);
  for (let n = 1; n <= extra; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  for (const title of TITLES) await harness.visit('shop', `/${title.toLowerCase().replace(' ', '-')}`, { title });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  return { harness, popup };
}

const focused = (popup) => popup.evaluate(() => {
  const { activeElement } = document;
  return activeElement.id || activeElement.textContent.trim();
});
const press = async (popup, key) => {
  await popup.keyboard.press(key);
  return focused(popup);
};
const status = (popup) => popup.$eval('#message', (node) => node.textContent);
const scrolled = (popup) => popup.evaluate(() => scrollY);

async function waitUntilClosed(popup) {
  for (let n = 0; n < 100 && !popup.isClosed(); n++) await wait(50);
  assert.ok(popup.isClosed(), 'The popup did not close');
}

test('keys alone filter, select and open a page', async (t) => {
  const { harness, popup } = await openShop(t);
  await popup.keyboard.type('shoes');
  assert.equal(await press(popup, 'ArrowDown'), 'Red shoes');
  assert.equal(await press(popup, 'ArrowDown'), 'Blue shoes');
  const opened = await harness.waitForNewPage(() => popup.keyboard.press('Enter'));
  await opened.waitForFunction(() => document.title === 'Blue shoes');
  assert.equal(opened.url(), harness.sites.page('shop', '/blue-shoes'));
});

test('arrow keys move between the search field and the rows', async (t) => {
  const { harness, popup } = await openShop(t);
  const rows = TITLES.toReversed();
  assert.equal(await focused(popup), 'search');
  for (const row of rows) assert.equal(await press(popup, 'ArrowDown'), row);
  assert.equal(await press(popup, 'ArrowDown'), rows.at(-1));
  for (const row of rows.slice(0, -1).toReversed()) assert.equal(await press(popup, 'ArrowUp'), row);
  assert.equal(await press(popup, 'ArrowUp'), 'search');
  assert.equal(await press(popup, 'ArrowUp'), 'search');

  for (const modifier of ['Shift', 'Control', 'Alt', 'Meta']) {
    await popup.keyboard.down(modifier);
    assert.equal(await press(popup, 'ArrowDown'), 'search', modifier);
    await popup.keyboard.up(modifier);
  }
  const composing = (key) => popup.evaluate((name) => {
    const event = new KeyboardEvent('keydown', { key: name, isComposing: true, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  }, key);
  await popup.keyboard.type('shoes');
  for (const key of ['ArrowDown', 'Escape']) assert.equal(await composing(key), false);
  assert.deepEqual([await focused(popup), await popup.$eval('#search', (node) => node.value)], ['search', 'shoes']);

  await popup.evaluate(() => document.activeElement.blur());
  assert.equal(await press(popup, 'ArrowDown'), 'Red shoes');
  await popup.focus('#export-csv');
  assert.equal(await press(popup, 'ArrowDown'), 'export-csv');
  await popup.focus('#recent');
  assert.equal(await press(popup, 'ArrowRight'), 'visited');
  assert.ok(await popup.$eval('#visited', (node) => node.checked));

  await popup.focus('#search');
  await popup.keyboard.type('zzz');
  assert.equal(await press(popup, 'ArrowDown'), 'search');
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('Escape clears the search from anywhere, and then closes the popup', async (t) => {
  const { harness } = await openShop(t);
  for (const [query, target] of [['shoes', '#search'], ['  ', '#search'], ['shoes', '#rows a'], ['shoes', '#export-csv']]) {
    const popup = await harness.openPopup();
    const all = await harness.waitForRows(popup);
    await popup.keyboard.type(query);
    await popup.focus(target);
    await harness.pressEscape(popup);
    await popup.waitForFunction(() => document.getElementById('search').value === '');
    assert.equal(await focused(popup), 'search');
    assert.deepEqual(await harness.readRows(popup), all);
    assert.equal(await status(popup), '4 pages listed');
    assert.deepEqual(harness.popupErrors(popup), []);
    // Also proves that the first Escape could have closed it.
    await harness.pressEscape(popup);
    await waitUntilClosed(popup);
  }
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  await popup.focus('#rows a');
  await harness.pressEscape(popup);
  await waitUntilClosed(popup);
});

test('new rows are shown from the top', async (t) => {
  const { popup } = await openShop(t, 18);
  for (const action of [
    () => popup.click('#visited'), // the order stays the same, so do the rows
    () => popup.click('#all'),
    () => popup.click('#site'),
    () => popup.type('#search', 'item'),
    () => popup.keyboard.press('Escape'),
  ]) {
    await popup.evaluate(() => scrollTo(0, 300));
    assert.equal(await scrolled(popup), 300);
    await action();
    await popup.waitForFunction(() => scrollY === 0, { timeout: 5_000 });
  }
});

test('the count is announced but takes no space', async (t) => {
  const { harness, popup } = await openShop(t);
  const region = () => popup.evaluate(() => {
    const node = document.getElementById('message');
    return { text: node.textContent, role: node.role, rendered: node.checkVisibility(), same: node === (window.region ??= node) };
  });
  const live = { role: 'status', rendered: true, same: true };
  assert.deepEqual(await region(), { text: '4 pages listed', ...live });
  assert.equal(await harness.readMessage(popup), '');
  const below = await popup.evaluate(() => document.documentElement.scrollHeight - Math.ceil(document.getElementById('rows').getBoundingClientRect().bottom + scrollY));
  assert.ok(below <= 0, `${below}px below the rows`);

  await popup.evaluate(() => {
    window.changes = [];
    new MutationObserver(() => window.changes.push(window.region.textContent)).observe(window.region, { childList: true, characterData: true, subtree: true });
  });
  await popup.keyboard.type('shoes');
  await popup.keyboard.type(' red');
  assert.deepEqual(await region(), { text: '1 page listed', ...live });
  await popup.keyboard.type('zzz');
  assert.deepEqual(await region(), { text: 'No matching pages', ...live });
  assert.equal(await harness.readMessage(popup), 'No matching pages');
  // Every address contains "sho", and an equal text is not written again.
  assert.deepEqual(await popup.evaluate(() => window.changes), ['2 pages listed', '1 page listed', 'No matching pages']);
});

test('every control has a name and a role', async (t) => {
  const { harness, popup } = await openShop(t);
  const session = await popup.createCDPSession();
  const { root } = await session.send('DOM.getDocument');
  const read = async (selector) => {
    const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    return Promise.all(nodeIds.map(async (nodeId) => {
      const { nodes: [node] } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
      return `${node.role.value}: ${node.name.value}`;
    }));
  };
  const controls = ['radio: This site', 'radio: All sites', 'searchbox: Search history', 'radio: Recent', 'radio: Most visited', 'button: Export as CSV', 'button: Export as JSON'];
  // Whatever can take the focus, so that a new control without a name fails here.
  const focusable = 'a, button, input, select, textarea, summary, [tabindex], [contenteditable]';
  assert.deepEqual(await read(focusable), [...controls, ...TITLES.toReversed().map((title) => `link: ${title}`)]);
  assert.deepEqual(await read('fieldset, #rows, #rows li'), ['group: Pages of', 'group: Sort by', 'list: Pages', ...TITLES.map(() => 'listitem: ')]);
  assert.match(await popup.$eval('#rows a', (link) => link.ariaDescription), /, 1 visit$/);

  await popup.keyboard.type('zzz');
  assert.deepEqual(await read(focusable), controls);
  assert.deepEqual(harness.popupErrors(popup), []);
});

test('the focus is visible on every control in light and dark', async (t) => {
  const { popup } = await openShop(t);
  const ring = () => popup.evaluate(() => {
    const element = document.activeElement;
    const styles = [getComputedStyle(element), getComputedStyle(element, '::after'), ...(element.labels ? [...element.labels].map((label) => getComputedStyle(label)) : [])];
    const style = styles.find(({ outlineStyle, outlineWidth, opacity }) => outlineStyle === 'solid' && parseFloat(outlineWidth) >= 2 && opacity === '1');
    const rgb = (color) => color.match(/\d+/g).map(Number);
    return { name: element.id || element.textContent, color: style && rgb(style.outlineColor), background: rgb(getComputedStyle(document.body).backgroundColor) };
  });
  for (const value of ['light', 'dark']) {
    await popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);
    await popup.focus('#site');
    const seen = [];
    for (let n = 0; n < 6; n++) {
      const { name, color, background } = await ring();
      seen.push(name);
      assert.ok(color, `${value}, ${name}: no ring`);
      assert.ok(contrast(color, background) >= 3, `${value}, ${name}: ${contrast(color, background)}`);
      await popup.keyboard.press('Tab');
    }
    assert.deepEqual(seen, ['site', 'search', 'recent', 'export-csv', 'export-json', 'Shopping cart']);
  }
});
