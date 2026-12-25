import assert from 'node:assert/strict';
import test from 'node:test';
import { toCsv, toJson } from '../../lib/export.js';
import { parseCsv } from '../harness/csv.mjs';

const HEADER = ['title', 'url', 'lastVisit', 'visits'];
const url = 'https://shop.example/';
const lastVisitTime = Date.UTC(2026, 11, 25, 3, 5, 7, 89) + 0.5; // Chrome gives fractions
const item = (title) => ({ id: '1', title, url, lastVisitTime, visitCount: 2, typedCount: 1 });

function rowsOf(items) {
  const csv = toCsv(items);
  assert.equal(csv[0], '\ufeff');
  const [header, ...rows] = parseCsv(csv.slice(1));
  assert.deepEqual(header, HEADER);
  return rows;
}

test('lib/export.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('one page in both formats', () => {
  assert.equal(toCsv([item('Cart')]), `\ufeff"title","url","lastVisit","visits"\r\n"Cart","${url}","2026-12-25T03:05:07.089Z","2"\r\n`);
  assert.equal(toJson([item('Cart')]), `[
  {
    "title": "Cart",
    "url": "${url}",
    "lastVisit": "2026-12-25T03:05:07.089Z",
    "visits": 2
  }
]
`);
});

test('no pages', () => {
  assert.deepEqual(rowsOf([]), []);
  assert.deepEqual(JSON.parse(toJson([])), []);
});

test('quotes, commas, line breaks and other languages survive', () => {
  for (const title of ['He said "hi", ok', '"', '""', 'a,b', 'a\nb', 'a\r\nb', '\n', '春のジャケット 🧥', 'a=1', "'quoted'"]) {
    assert.deepEqual(rowsOf([item(title), item('next')]).map((row) => row[0]), [title, 'next']);
    assert.equal(JSON.parse(toJson([item(title)]))[0].title, title);
  }
});

test('CSV cells that a spreadsheet would run get an apostrophe, JSON keeps the title', () => {
  for (const title of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '=HYPERLINK("http://x.example","y")']) {
    assert.equal(rowsOf([item(title)])[0][0], `'${title}`);
    assert.equal(JSON.parse(toJson([item(title)]))[0].title, title);
  }
});

test('missing and impossible values are empty', () => {
  assert.deepEqual(rowsOf([{ url }]), [['', url, '', '']]);
  assert.deepEqual(JSON.parse(toJson([{ url }])), [{ title: '', url, lastVisit: null, visits: null }]);
  for (const time of [NaN, Infinity, 8.64e15 + 1]) assert.equal(JSON.parse(toJson([{ url, lastVisitTime: time }]))[0].lastVisit, null);
  assert.equal(rowsOf([{ url, visitCount: 0 }])[0][3], '0');
});
