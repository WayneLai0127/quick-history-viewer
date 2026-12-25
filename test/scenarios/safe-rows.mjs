// The popup before and after building its rows with DOM APIs.
import assert from 'node:assert/strict';
import { ROW_SELECTOR } from '../harness/index.mjs';

const BEFORE = 'c08e904';
const PAGES = [
  ['/markup', '<b>x</b><img src=x>'],
  ['/untitled', ''],
  [`/find?q="red shoes"&lt;1`, 'Search'],
  ['/cart', 'Shopping cart'],
];

const outline = (popup, pathname) => popup.$$eval(ROW_SELECTOR, (rows, wanted) => {
  for (const row of rows) {
    row.style.outline = new URL(row.querySelector('a').href).pathname === wanted ? '3px solid #dc2626' : '';
    row.style.outlineOffset = '-3px';
  }
}, pathname);

// What the popup shows for each page, next to the URL that Chrome recorded.
async function inspect(harness, popup) {
  const recorded = await harness.history(popup);
  const rows = await popup.$$eval(ROW_SELECTOR, (all) => all.map((row) => {
    const link = row.querySelector('a');
    return { link: link.textContent, href: link.href, elements: row.querySelectorAll('b, img').length };
  }));
  const at = (pathname) => (item) => new URL(item.href ?? item.url).pathname === pathname;
  const markup = rows.find(at('/markup'));
  const untitled = rows.find(at('/untitled'));
  const quoted = rows.find(at('/find'));
  const { url } = recorded.find(at('/find'));
  return { markup, untitled, quoted, url, elements: rows.reduce((sum, row) => sum + row.elements, 0) };
}

const report = (name, { markup, untitled, quoted, url, elements }) => `${name}
  HTML title, link text:   ${markup.link}
  b and img elements:      ${elements}
  Untitled page, link:     ${untitled.link}
  Search, URL in history:  ${new URL(url).search}
  Search, URL of the link: ${new URL(quoted.href).search}`;

export default async function safeRows({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt(BEFORE) });
  const after = await startHarness();
  for (const [path, title] of PAGES) {
    await Promise.all([before, after].map((harness) => harness.visit('shop', path, { title })));
  }

  const popups = [];
  for (const harness of [before, after]) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup, (rows) => rows.length === PAGES.length);
    popups.push(popup);
  }
  const [old, now] = await Promise.all([before, after].map((harness, i) => inspect(harness, popups[i])));
  assert.equal(old.elements, 2);
  assert.notEqual(old.quoted.href, old.url);
  assert.equal(now.elements, 0);
  assert.equal(now.markup.link, PAGES[0][1]);
  assert.equal(now.untitled.link, now.untitled.href);
  assert.equal(now.quoted.href, now.url);
  assert.deepEqual(after.popupErrors(popups[1]), []);

  const sides = `Left: before (${BEFORE}). Right: after.`;
  const mark = (pathname) => () => Promise.all(popups.map((popup) => outline(popup, pathname)));
  await clip(popups, { caption: `${sides} Same four visits in two Chromes. The title is now the link, not the time. The corrected time comes from an earlier change.` });
  await clip(popups, { caption: `${sides} The page title is ${PAGES[0][1]}. It was rendered as HTML, now it is text (red outline added by the recorder).`, hold: 4 }, mark('/markup'));
  await clip(popups, { caption: `${sides} A page with no title showed only a time, now it shows its URL.`, hold: 4 }, mark('/untitled'));
  await clip(popups, { caption: `${sides} A search URL with quotes and &lt; in it. The next clip compares the link addresses.` }, mark('/find'));

  await after.page.goto(after.sites.textPage('Read from the two popups', `${report('BEFORE', old)}\n\n${report('AFTER', now)}`));
  await clip(after.page, { caption: 'Before, the search link did not lead to the visited address. After, it does.', hold: 6 });
}
