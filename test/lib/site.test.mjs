import assert from 'node:assert/strict';
import test from 'node:test';
import { siteOf } from '../../lib/site.js';

test('lib/site.js loads without chrome or document', () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
});

test('siteOf returns the host with its port', () => {
  assert.equal(siteOf('https://shop.example/cart?a=/b'), 'shop.example');
  assert.equal(siteOf('http://shop.localhost:8080/'), 'shop.localhost:8080');
  assert.equal(siteOf('about:blank'), undefined);
});
