import assert from 'node:assert/strict';
import test from 'node:test';
import { formatVisitTime } from '../../lib/time.js';

const now = Date.parse('2026-12-25T12:00:00Z');

// ICU versions differ in the kind of space before AM and PM.
const shown = (time, options) =>
  formatVisitTime(typeof time === 'string' ? Date.parse(time) : time, { now, locale: 'en-US', ...options }).replace(/\s+/g, ' ');

test('lib/time.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

for (const [name, time, timeZone, text] of [
  ['UTC', '2026-12-25T03:05:00Z', 'UTC', 'Dec 25, 3:05 AM'],
  ['ahead of UTC', '2026-12-25T03:05:00Z', 'Asia/Taipei', 'Dec 25, 11:05 AM'],
  ['half-hour zone', '2026-12-25T03:05:00Z', 'Asia/Kolkata', 'Dec 25, 8:35 AM'],
  ['half-hour zone, past midnight', '2026-12-24T18:45:00Z', 'Asia/Kolkata', 'Dec 25, 12:15 AM'],
  ['45-minute zone', '2026-12-25T03:05:00Z', 'Asia/Kathmandu', 'Dec 25, 8:50 AM'],
  ['the next day already', '2026-12-25T10:30:00Z', 'Pacific/Kiritimati', 'Dec 26, 12:30 AM'],
  ['still the day before', '2026-12-25T10:30:00Z', 'Pacific/Pago_Pago', 'Dec 24, 11:30 PM'],
  ['winter time', '2026-01-15T17:00:00Z', 'America/New_York', 'Jan 15, 12:00 PM'],
  ['summer time', '2026-07-15T17:00:00Z', 'America/New_York', 'Jul 15, 1:00 PM'],
  ['last moment of a day', '2026-12-24T23:59:59.999Z', 'UTC', 'Dec 24, 11:59 PM'],
  ['first moment of a day', '2026-12-25T00:00:00Z', 'UTC', 'Dec 25, 12:00 AM'],
  ['fraction of a millisecond, as Chrome gives', Date.parse('2026-12-24T23:59:59.999Z') + 0.7, 'UTC', 'Dec 24, 11:59 PM'],
]) {
  test(`${name}: ${text} in ${timeZone}`, () => assert.equal(shown(time, { timeZone }), text));
}

test('the year is shown when it is not the current year', () => {
  assert.equal(shown('2025-12-25T03:05:00Z', { timeZone: 'UTC' }), 'Dec 25, 2025, 3:05 AM');
  assert.equal(shown('2027-01-02T03:05:00Z', { timeZone: 'UTC' }), 'Jan 2, 2027, 3:05 AM');
});

test('the current year is that of the shown time zone', () => {
  const newYear = { now: Date.parse('2027-01-01T03:00:00Z') };
  const visit = '2026-12-31T20:00:00Z';
  assert.equal(shown(visit, { ...newYear, timeZone: 'UTC' }), 'Dec 31, 2026, 8:00 PM');
  assert.equal(shown(visit, { ...newYear, timeZone: 'Asia/Taipei' }), 'Jan 1, 4:00 AM');
  assert.equal(shown(visit, { ...newYear, timeZone: 'America/New_York' }), 'Dec 31, 3:00 PM');
});

test('order, month name and 12 or 24 hours follow the language', () => {
  const evening = '2026-12-25T15:05:00Z';
  assert.equal(shown(evening, { timeZone: 'UTC', locale: 'en-GB' }), '25 Dec, 15:05');
  assert.equal(shown(evening, { timeZone: 'UTC', locale: 'zh-TW' }), '12月25日 下午3:05');
});

test('the time zone of the machine is used by default', (t) => {
  const { TZ } = process.env;
  t.after(() => {
    if (TZ === undefined) delete process.env.TZ;
    else process.env.TZ = TZ;
  });
  process.env.TZ = 'Pacific/Kiritimati';
  assert.equal(shown('2026-12-25T10:30:00Z'), 'Dec 26, 12:30 AM');
  process.env.TZ = 'Pacific/Pago_Pago';
  assert.equal(shown('2026-12-25T10:30:00Z'), 'Dec 24, 11:30 PM');
});

test('a missing time gives no text instead of the current time', () => {
  for (const ms of [undefined, null, NaN]) assert.equal(formatVisitTime(ms), '');
});
