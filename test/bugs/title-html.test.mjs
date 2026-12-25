import assert from 'node:assert/strict';
import test from 'node:test';
import { useHarness } from '../harness/index.mjs';

test('HTML in a page title is shown as text', { expectFailure: /title became HTML/ }, async (t) => {
  const harness = await useHarness(t);
  const title = '<b>x</b><img src=x>';
  await harness.visit('shop', '/markup', { title });
  const popup = await harness.openPopup();
  const [row] = await harness.waitForRows(popup);
  assert.equal((await harness.history(popup))[0].title, title);
  const elements = await popup.$$eval('b, img', (all) => all.length);
  assert.ok(elements === 0 && row.text.includes(title), `The title became HTML: ${row.html}`);
});
