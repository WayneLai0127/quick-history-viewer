import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { referencedFiles, repoRoot } from '../harness/extension.mjs';
import { useHarness } from '../harness/index.mjs';

test('lib/render.js loads without chrome or document', async () => {
  assert.equal(typeof chrome, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof (await import('../../lib/render.js')).renderRows, 'function');
});

test('product code does not use innerHTML or its relatives', () => {
  const files = referencedFiles(repoRoot).filter((file) => /\.(html|js)$/.test(file));
  assert.ok(files.includes('lib/render.js'));
  for (const file of files) {
    assert.doesNotMatch(readFileSync(path.join(repoRoot, file), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
  }
});

// Calls renderRows once per list on a new <ul>, in the real popup page.
const render = (popup, ...lists) => popup.evaluate(async (all) => {
  const { renderRows } = await import('/lib/render.js');
  const { formatVisitTime } = await import('/lib/time.js');
  const list = document.createElement('ul');
  for (const items of all) renderRows(list, items);
  return {
    html: list.innerHTML,
    times: all.flat().map((item) => formatVisitTime(item.lastVisitTime)),
    tags: [...list.children].map((row) => row.tagName),
    links: [...list.querySelectorAll('a')].map((link) => ({ text: link.textContent, href: link.getAttribute('href'), tooltip: link.title })),
    elements: list.querySelectorAll('b, img').length,
  };
}, lists);

test('renderRows builds the rows', async (t) => {
  const harness = await useHarness(t);
  const popup = await harness.openPopup();
  const lastVisitTime = 1766637600000;
  const url = 'http://shop.localhost/a';

  await t.test('one row: the title as the link, then the time', async () => {
    const { html, times } = await render(popup, [{ url, title: 'First', lastVisitTime }]);
    assert.equal(html, `<li><a href="${url}" target="_blank" dir="auto" title="First\n${url}" aria-description="${times[0]}">First</a><span class="meta"><span class="time">${times[0]}</span></span></li>`);
  });

  await t.test('the visits and, when asked for, the site follow the time', async () => {
    const meta = (visitCount, withSite) => popup.evaluate(async (item, options) => {
      const { renderRows } = await import('/lib/render.js');
      const list = document.createElement('ul');
      renderRows(list, [item], options);
      const line = list.querySelector('.meta');
      return { parts: [...line.children].map((node) => node.className), text: line.textContent.slice(line.firstChild.textContent.length), sameWords: list.querySelector('a').ariaDescription === line.textContent.replaceAll(' · ', ', ') };
    }, { url: 'https://www.shop.example:8443/a', title: 'First', lastVisitTime, visitCount }, { withSite });
    assert.deepEqual(await meta(1, false), { parts: ['time', 'visits'], text: ' · 1 visit', sameWords: true });
    assert.deepEqual(await meta(1234567, true), { parts: ['time', 'visits', 'site'], text: ' · 1,234,567 visits · shop.example:8443', sameWords: true });
    for (const none of [0, undefined]) assert.deepEqual(await meta(none, true), { parts: ['time', 'site'], text: ' · shop.example:8443', sameWords: true });
  });

  await t.test('rows are appended in the given order', async () => {
    const [first, second, third] = ['First', 'Second', 'Third'].map((title) => ({ url, title, lastVisitTime }));
    const { links, tags } = await render(popup, [first, second], [third]);
    assert.deepEqual(links.map((link) => link.text), ['First', 'Second', 'Third']);
    assert.deepEqual(tags, ['LI', 'LI', 'LI']);
  });

  await t.test('an empty or missing title falls back to the URL', async () => {
    const { links } = await render(popup, [{ url, title: '', lastVisitTime }, { url, lastVisitTime }]);
    assert.deepEqual(links.map((link) => link.text), [url, url]);
    assert.deepEqual(links.map((link) => link.tooltip), [url, url]);
  });

  await t.test('HTML in a title or URL stays text', async () => {
    const title = '<b>x</b><img src=x>';
    const { links, elements } = await render(popup, [{ url, title, lastVisitTime }, { url: `${url}?${title}`, title: '', lastVisitTime }]);
    assert.deepEqual(links.map((link) => link.text), [title, `${url}?${title}`]);
    assert.equal(elements, 0);
  });

  await t.test('a URL with spaces and quotes keeps its href', async () => {
    const raw = `http://shop.localhost/a b?q="blue shoes" 'x' target=_self&lt;`;
    const { links } = await render(popup, [{ url: raw, title: 'Search', lastVisitTime }]);
    assert.deepEqual(links, [{ text: 'Search', href: raw, tooltip: `Search\n${raw}` }]);
  });
});

test('visited pages keep their exact URL, and an untitled page shows it', async (t) => {
  const harness = await useHarness(t);
  const untitled = await harness.visit('shop', '/untitled', { title: '' });
  await harness.visit('shop', `/a b'c"d?q="blue shoes" 'x'&lt;b&gt;&quot;&amp;z=1`, { title: 'Search' });
  const popup = await harness.openPopup();
  const rows = await harness.waitForRows(popup, (all) => all.length === 2);
  const recorded = await harness.history(popup);
  assert.match(recorded[0].url, /&lt;b&gt;&quot;&amp;z=1$/);
  assert.deepEqual(rows.map((row) => row.href), recorded.map((item) => item.url));
  assert.ok(rows[1].text.startsWith(`${untitled}\n`), rows[1].text);
  assert.deepEqual(harness.popupErrors(popup), []);
});
