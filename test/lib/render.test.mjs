import assert from 'node:assert/strict';
import test from 'node:test';
import { renderRows } from '../../lib/render.js';
import { formatVisitTime } from '../../lib/time.js';

test('lib/render.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('renderRows appends the rows one by one, in the given order', () => {
  const steps = [];
  const table = {
    get innerHTML() { return steps.at(-1) ?? ''; },
    set innerHTML(html) { steps.push(html); },
  };
  const items = [
    { url: 'http://shop.localhost/a', title: 'First', lastVisitTime: 1766637600000 },
    { url: 'http://shop.localhost/b', title: 'Second', lastVisitTime: 1766637660000 },
  ];
  const [first, second] = items.map(({ url, title, lastVisitTime }) => `<tr class='active-row'>
		<td><a href=${url} target='_blank'>${formatVisitTime(lastVisitTime)}</a> ${title}</td>
		</tr>`);

  renderRows(table, items);
  assert.deepEqual(steps, [first, first + second]);
});
