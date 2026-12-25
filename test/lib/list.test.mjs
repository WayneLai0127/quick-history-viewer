import assert from 'node:assert/strict';
import test from 'node:test';
import { listed } from '../../lib/list.js';

const page = (title, url = 'https://shop.example/') => ({ title, url });
const many = Array.from({ length: 600 }, (_, i) => page(`Item ${i}`, `https://shop.example/${i % 24 ? 'plain' : 'special'}/${i}`));
const titles = (items, query) => listed(items, { query }).map((item) => item.title);

test('lib/list.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('without a word the first 20 items are listed, in the given order', () => {
  const before = structuredClone(many);
  for (const query of [undefined, '', '  \t\u3000']) assert.deepEqual(listed(many, { query }), many.slice(0, 20));
  assert.deepEqual(listed(many, { limit: 2 }), many.slice(0, 2));
  assert.deepEqual(many, before);
});

test('the whole list is searched, then cut to 20', () => {
  assert.deepEqual(titles(many, 'item 599'), ['Item 599']);
  assert.deepEqual(titles(many, 'special'), Array.from({ length: 20 }, (_, i) => `Item ${i * 24}`));
});

test('every word must be in the title or the URL, in any case', () => {
  const items = [page('Blue Shoes', 'https://shop.example/Sale/1'), page('Red shoes'), page(undefined, 'https://shop.example/BLUE')];
  for (const [query, expected] of [
    ['bLuE', ['Blue Shoes', undefined]],
    ['SHOES', ['Blue Shoes', 'Red shoes']],
    ['sale', ['Blue Shoes']],
    [' shoes   blue ', ['Blue Shoes']],
    ['blue\u3000sale', ['Blue Shoes']],
    ['blue red', []],
    ['undefined', []],
  ]) assert.deepEqual(titles(items, query), expected, query);
});

test('an encoded URL matches as written and as read', () => {
  const items = [page('Tokyo', 'https://wiki.example/%E6%9D%B1%E4%BA%AC?q=a%20b')];
  for (const query of ['東京', '%E6%9D%B1', '%e6%9d%b1']) assert.deepEqual(titles(items, query), ['Tokyo'], query);
});

test('a URL that cannot be decoded still matches as written', () => {
  for (const url of ['https://shop.example/%zz', 'https://shop.example/100%', 'https://shop.example/%E6%9D']) {
    assert.deepEqual(titles([page('Odd', url)], 'shop.example'), ['Odd'], url);
  }
});

test('special characters are ordinary text', () => {
  const items = [page('What (now)? [a.*b] <b>x</b>'), page('Plain')];
  for (const query of ['.*', '(', '[', '?', '<b>', '</b>']) assert.deepEqual(titles(items, query), [items[0].title], query);
  assert.deepEqual(titles(items, '\\'), []);
});

test('the most visited come first, and equal counts keep the given order', () => {
  const items = [2, undefined, 7, 0, 2, 1, 7].map((visitCount, i) => ({ ...page(`Item ${i}`), visitCount }));
  const before = structuredClone(items);
  assert.deepEqual(listed(items, { mostVisited: true }).map((item) => item.title), [2, 6, 0, 4, 5, 1, 3].map((i) => `Item ${i}`));
  assert.deepEqual(items, before);
});

test('all matches are ranked before the list is cut', () => {
  const items = many.map((item, i) => ({ ...item, visitCount: i }));
  const first = (query) => listed(items, { query, mostVisited: true, limit: 2 }).map((item) => item.title);
  assert.deepEqual(first(''), ['Item 599', 'Item 598']);
  assert.deepEqual(first('special'), ['Item 576', 'Item 552']);
});
