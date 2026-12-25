import assert from 'node:assert/strict';
import test from 'node:test';
import { itemsOfSite, siteOf, webPages } from '../../lib/site.js';

test('lib/site.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('siteOf returns the host with its port, without a leading www.', () => {
  for (const [url, site] of [
    ['https://shop.example/cart?a=/b', 'shop.example'],
    ['http://shop.example:80/', 'shop.example'],
    ['http://shop.localhost:8080/', 'shop.localhost:8080'],
    ['https://www.shop.example/', 'shop.example'],
    ['https://www.shop.example:8443/', 'shop.example:8443'],
    ['https://sub.shop.example/', 'sub.shop.example'],
    ['https://shop.www.example/', 'shop.www.example'],
    ['https://wwwshop.example/', 'wwwshop.example'],
    ['https://user:secret@SHOP.example/', 'shop.example'],
    ['https://bücher.example/', 'xn--bcher-kva.example'],
    ['http://127.0.0.1:3000/', '127.0.0.1:3000'],
    ['http://[::1]:3000/', '[::1]:3000'],
  ]) assert.equal(siteOf(url), site, url);
});

test('siteOf returns undefined for anything that is not a web page', () => {
  for (const url of [
    undefined, null, '', 'shop.example', 'about:blank', 'chrome://version/', 'chrome-extension://abc/popup.html',
    'file:///tmp/a.html', 'file://server/a.html', 'data:text/html,x', 'blob:https://shop.example/1',
    'filesystem:https://shop.example/temporary/a', 'view-source:https://shop.example/',
  ]) assert.equal(siteOf(url), undefined, String(url));
});

test('itemsOfSite keeps the exact site, newest first, without a limit', () => {
  const urls = [
    'https://shop.example/old',
    'https://notshop.example/',
    'https://www.shop.example/new',
    'https://sub.shop.example/',
    'http://shop.example/newest',
    'https://shop.example:8443/',
    'https://docs.example/?from=https://shop.example/',
    'file:///shop.example/',
  ];
  const items = urls.map((url, i) => ({ url, lastVisitTime: i }));
  assert.deepEqual(itemsOfSite(items, 'shop.example').map((item) => item.url), [urls[4], urls[2], urls[0]]);
  assert.deepEqual(itemsOfSite(items, 'shop.example:8443').map((item) => item.url), [urls[5]]);

  const many = Array.from({ length: 30 }, (_, i) => ({ url: `https://shop.example/${i}`, lastVisitTime: i }));
  assert.deepEqual(itemsOfSite(many, 'shop.example').map((item) => item.lastVisitTime), Array.from({ length: 30 }, (_, i) => 29 - i));
});

test('webPages keeps the pages of every site, newest first', () => {
  const items = ['https://shop.example/', 'file:///a.html', 'http://news.example/', 'chrome-extension://abc/a.html', 'https://sub.shop.example/']
    .map((url, i) => ({ url, lastVisitTime: i }));
  assert.deepEqual(webPages(items).map((item) => item.lastVisitTime), [4, 2, 0]);
});
