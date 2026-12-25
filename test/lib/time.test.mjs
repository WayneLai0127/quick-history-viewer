import assert from 'node:assert/strict';
import test from 'node:test';
import { formatVisitTime } from '../../lib/time.js';

test('lib/time.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('formatVisitTime gives the same text as before the split into modules', () => {
  // Taken from millisecondToHours in popup_script.js at bf223e7.
  for (const [ms, text] of [
    [1766634000000, '12/25-11:32'],
    [1767225600000, '1/1-7:52'],
    [1709251199500, '3/1-7:52'],
    [1783166730250, '7/4-19:57'],
  ]) assert.equal(formatVisitTime(ms), text);
});
