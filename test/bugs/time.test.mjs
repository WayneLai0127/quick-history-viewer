import assert from 'node:assert/strict';
import test from 'node:test';
import { showsLocalTime, useHarness } from '../harness/index.mjs';

for (const timezone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
  test(`a visit shows its local date and time in ${timezone}`, { expectFailure: /not the local time/ }, async (t) => {
    const harness = await useHarness(t, { timezone });
    const url = await harness.visit('shop', '/cart', { title: 'Shopping cart' });
    const popup = await harness.openPopup();
    const [row] = await harness.waitForRows(popup);
    const [{ lastVisitTime }] = (await harness.history(popup)).filter((item) => item.url === url);
    const expected = new Date(lastVisitTime).toLocaleString('en-US', { timeZone: timezone });
    const shown = row.text.replace('Shopping cart', '');
    assert.ok(showsLocalTime(shown, lastVisitTime, timezone), `"${row.text}" is not the local time ${expected}`);
  });
}
