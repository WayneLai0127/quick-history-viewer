import assert from 'node:assert/strict';
import test from 'node:test';
import { useHarness } from './harness/index.mjs';

const summary = (rows) => rows.map((row) => {
  const [title, details] = row.text.split('\n');
  return `${title}: ${details.split(' · ')[1]}`;
});

test('rows show their visits, and "Most visited" ranks the whole history', async (t) => {
  const harness = await useHarness(t);
  const visit = (name, path, title) => harness.visit(name, path, { title });
  for (let n = 0; n < 3; n++) {
    await visit('shop', '/cart', 'Cart');
    if (n < 2) await visit('shop', '/orders', 'Orders');
    for (const path of ['/', '/x']) if (n || path === '/') await visit('news', path, `News ${path}`);
  }
  await visit('news', '/', 'News /');
  for (let n = 1; n <= 20; n++) await visit('shop', `/item/${n}`, `Item ${n}`);

  const popup = await harness.openPopup();
  assert.equal(await popup.$eval('h1', (node) => node.innerText), 'History');
  const recent = await harness.waitForRows(popup);
  const items = Array.from({ length: 20 }, (_, i) => `Item ${20 - i}: 1 visit`);
  assert.deepEqual(summary(recent), items);

  const read = async (action) => {
    await action();
    return summary(await harness.readRows(popup));
  };
  assert.deepEqual(await read(() => popup.click('#visited')), ['Cart: 3 visits', 'Orders: 2 visits', ...items.slice(0, 18)]);
  assert.deepEqual(await read(() => popup.type('#search', 'or')), ['Orders: 2 visits']);
  assert.deepEqual(await read(() => popup.click('#recent')), ['Orders: 2 visits']);
  assert.deepEqual(await read(async () => {
    await popup.click('#search', { count: 3 });
    await popup.keyboard.press('Backspace');
  }), items);
  assert.deepEqual(await harness.readRows(popup), recent);

  await popup.click('#visited');
  await popup.click('#all');
  const all = await harness.waitForRows(popup, (rows) => rows[0].text.startsWith('News'));
  assert.deepEqual(summary(all).slice(0, 4), ['News /: 4 visits', 'Cart: 3 visits', 'News /x: 2 visits', 'Orders: 2 visits']);
  assert.ok(all[0].text.endsWith(` · 4 visits · ${harness.sites.host('news')}`), all[0].text);
  assert.deepEqual(harness.popupErrors(popup), []);

  const again = await harness.openPopup();
  assert.deepEqual(await harness.waitForRows(again), recent);
  assert.equal(await again.$eval('#sort :checked', (node) => node.id), 'recent');
});
