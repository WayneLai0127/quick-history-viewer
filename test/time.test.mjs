import assert from 'node:assert/strict';
import test from 'node:test';
import { showsLocalTime } from './harness/time.mjs';

const ms = Date.UTC(2026, 11, 25, 15, 5); // 23:05 in Taipei, 05:05 the next day in Kiritimati

test('showsLocalTime accepts common formats of the right time', () => {
  for (const text of ['12/25-23:05', 'Dec 25, 11:05 PM', '25 December 2026, 23:05', '2026-12-25 23:05:41', 'Fri, Dec 25, 2026, 11:05\u202fPM']) {
    assert.ok(showsLocalTime(text, ms, 'Asia/Taipei'), text);
  }
  assert.ok(showsLocalTime('12/26-5:05', ms, 'Pacific/Kiritimati'));
  assert.ok(showsLocalTime('Dec 26, 5:05 AM', ms, 'Pacific/Kiritimati'));
});

test('showsLocalTime rejects a wrong hour, minute, half, day or month', () => {
  for (const text of ['12/25-22:05', '12/25-23:06', '12/25-11:05', 'Dec 25, 11:05 AM', '12/24-23:05', 'Nov 25, 23:05', '25, 23:05', '12/25', '']) {
    assert.ok(!showsLocalTime(text, ms, 'Asia/Taipei'), text);
  }
});

test('showsLocalTime needs both the day and the month when they are the same number', () => {
  const twelfth = Date.UTC(2026, 11, 12, 8, 30);
  assert.ok(showsLocalTime('12/12-8:30', twelfth, 'UTC'));
  assert.ok(!showsLocalTime('12-8:30', twelfth, 'UTC'));
});
