import assert from 'node:assert/strict';
import test from 'node:test';
import { useHarness } from '../harness/index.mjs';

test('a page of another site is not listed because its query mentions this site', { expectFailure: /another site is listed/ }, async (t) => {
  const harness = await useHarness(t);
  const foreign = await harness.visit('docs', `/help?from=${harness.sites.host('shop')}`);
  const own = await harness.visit('shop', '/cart');
  const popup = await harness.openPopup();
  const rows = await harness.waitForRows(popup, (all) => all.some((row) => row.href === own));
  assert.ok((await harness.history(popup)).some((item) => item.url === foreign));
  assert.ok(!rows.some((row) => row.href === foreign), 'A page of another site is listed');
});
