import assert from 'node:assert/strict';
import test from 'node:test';
import { contrast } from './harness/contrast.mjs';
import { extensionWithWideScrollbar, textContrasts, useHarness } from './harness/index.mjs';

const LONG_TITLE = 'A long page title about spring jackets, waterproof boots and everything else that this shop sells';
const LONG_PATH = `/untitled/${'segment/'.repeat(30)}`;
const MESSAGES = ['No history for this site', 'No history', 'Loading…', 'History could not be loaded', 'No matching pages'];

async function openWithTwentyRows(t, options) {
  const harness = await useHarness(t, options);
  for (let n = 1; n <= 17; n++) await harness.visit('shop', `/item/${n}`, { title: `Item ${n}` });
  const untitled = await harness.visit('shop', LONG_PATH, { title: '' });
  const long = await harness.visit('shop', '/long', { title: LONG_TITLE });
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === 20);
  // The popup window follows its content a moment later.
  await popup.waitForFunction(() => {
    const size = `${innerWidth}x${innerHeight}`;
    window.sameSize = size === window.lastSize ? window.sameSize + 1 : 0;
    window.lastSize = size;
    return window.sameSize === 10;
  }, { polling: 50 });
  return { harness, popup, long, untitled };
}

const measure = (popup) => popup.evaluate(() => ({
  window: innerWidth,
  content: document.documentElement.clientWidth,
  scroll: document.documentElement.scrollWidth,
  scrollsDown: document.documentElement.scrollHeight > innerHeight,
  heights: [...new Set([...document.querySelectorAll('#rows li')].slice(1).map((row) => row.offsetHeight))],
  links: [...document.querySelectorAll('#rows a')].slice(0, 3).map((link) => ({ cut: link.scrollWidth > link.clientWidth && getComputedStyle(link).textOverflow === 'ellipsis', tooltip: link.title })),
}));

// Whether heading and switch share a line, whether sort and export do, and the free space left and right.
const toolbar = (popup) => popup.evaluate(() => {
  const box = (selector) => document.querySelector(selector).getBoundingClientRect();
  const { clientWidth } = document.documentElement;
  const middle = ({ top, bottom }) => (top + bottom) / 2;
  return {
    oneLine: Math.abs(middle(box('h1')) - middle(box('#scope'))) < 1 && box('h1').height === 20 && box('h1').right < box('#scope').left,
    left: Math.min(box('h1').left, box('#search').left, box('#sort').left),
    export: Math.abs(middle(box('.export')) - middle(box('#sort'))) < 1 && box('.export').height === box('#sort').height && box('.export').left - box('#sort').right >= 8,
    right: clientWidth - Math.max(box('#scope').right, box('#search').right, box('.export').right),
  };
});

const colorOf = (popup, selector, property) =>
  popup.$eval(selector, (node, name) => getComputedStyle(node)[name], property);
// The value of a CSS variable, in the form of a computed colour.
const variable = (popup, name) => popup.evaluate((value) => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${value})`;
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}, name);
const rgb = (color) => color.match(/\d+/g).map(Number);
const useScheme = (popup, value) => popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);

test('20 rows fit the width, and long titles are cut to one line', async (t) => {
  const { harness, popup, long, untitled } = await openWithTwentyRows(t);
  const cart = harness.sites.page('shop', '/cart');
  const { heights, ...rest } = await measure(popup);
  assert.deepEqual(rest, {
    window: 360,
    content: 360,
    scroll: 360,
    scrollsDown: true,
    links: [
      { cut: false, tooltip: `Shopping cart\n${cart}` },
      { cut: true, tooltip: `${LONG_TITLE}\n${long}` },
      { cut: true, tooltip: untitled },
    ],
  });
  assert.equal(heights.length, 1, `Row heights: ${heights}`);

  await t.test('the controls fit beside the heading', async () => {
    assert.deepEqual(await toolbar(popup), { oneLine: true, left: 16, export: true, right: 16 });
  });

  await t.test('a very long second line does not wrap', async () => {
    await popup.$$eval('.visits', (all) => { all[4].textContent = 'many-long-host-names.'.repeat(9); });
    await popup.$$eval('.time', (all) => { all[3].textContent = 'Donnerstag, 25. Dezember 2025 '.repeat(5); });
    assert.deepEqual((await measure(popup)).heights, heights);
  });

  await t.test('the heading stays in view, and the last row can be reached', async () => {
    const places = await popup.evaluate(() => {
      scrollTo(0, document.documentElement.scrollHeight);
      return {
        header: document.querySelector('header').getBoundingClientRect().top,
        lastRow: document.querySelector('#rows li:last-child').getBoundingClientRect().bottom,
        window: innerHeight,
      };
    });
    assert.equal(places.header, 0);
    assert.equal(await colorOf(popup, 'header', 'backgroundColor'), await variable(popup, '--background'));
    assert.ok(places.lastRow <= places.window + 1, JSON.stringify(places));
  });

  await t.test('a row focused with the keyboard is fully in view', async () => {
    const focusedRow = () => popup.evaluate(() => {
      const row = document.activeElement.closest('#rows li');
      const { top, bottom } = row.getBoundingClientRect();
      return {
        index: [...row.parentElement.children].indexOf(row),
        hidden: Math.max(document.querySelector('header').getBoundingClientRect().bottom - top, bottom - innerHeight),
      };
    });
    await popup.focus('#rows li:first-child a');
    for (const [key, order] of [['Tab', 1], ['Shift+Tab', -1]]) {
      for (let step = 1; step < 20; step++) {
        if (order < 0) await popup.keyboard.down('Shift');
        await popup.keyboard.press('Tab');
        if (order < 0) await popup.keyboard.up('Shift');
        const { index, hidden } = await focusedRow();
        assert.equal(index, order > 0 ? step : 19 - step);
        assert.ok(hidden < 1, `${key} to row ${index}: ${hidden}px are hidden`);
      }
    }
  });
});

test('a scrollbar that takes space causes no sideways scroll', async (t) => {
  const { popup } = await openWithTwentyRows(t, { extensionPath: extensionWithWideScrollbar(), scrollbars: true });
  const { window, content, scroll } = await measure(popup);
  assert.equal(window - content, 15, 'The scrollbar takes no space');
  assert.equal(scroll, content);
  assert.ok(content >= 330, `Only ${content}px are left`);
  assert.deepEqual(await toolbar(popup), { oneLine: true, left: 16, export: true, right: 16 });
});

test('the whole row is the link', async (t) => {
  const harness = await useHarness(t);
  const cart = await harness.visit('shop', '/cart', { title: 'Cart' });
  const box = async (popup, selector) => (await popup.$(selector)).boundingBox();
  for (const place of ['time', 'right edge']) {
    const popup = await harness.openPopup();
    await harness.waitForRows(popup);
    const row = await box(popup, '#rows li');
    const time = await box(popup, '.time');
    const [x, y] = place === 'time' ? [time.x + 5, time.y + time.height / 2] : [row.x + row.width - 3, row.y + 3];
    const opened = await harness.waitForNewPage(() => popup.mouse.click(x, y));
    await opened.waitForFunction(() => document.title === 'Cart');
    assert.equal(opened.url(), cart, place);
    await opened.close();
  }
});

test('text has a contrast of at least 4.5 in light and dark', async (t) => {
  assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21);
  assert.equal(contrast([118, 118, 118], [255, 255, 255]).toFixed(2), '4.54');

  const harness = await useHarness(t);
  await harness.visit('shop', '/orders', { title: 'Orders' });
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === 2);

  const check = async (state, count) => {
    const entries = await textContrasts(popup);
    assert.equal(entries.length, count, `${state}: ${JSON.stringify(entries)}`);
    for (const { text, ratio } of entries) assert.ok(ratio >= 4.5, `${state}, "${text}": ${ratio.toFixed(2)}`);
  };
  const backgrounds = [];
  for (const scheme of ['light', 'dark']) {
    await useScheme(popup, scheme);
    backgrounds.push(await colorOf(popup, 'body', 'backgroundColor'));
    await popup.hover('h1');
    await check(scheme, 16);

    const background = rgb(backgrounds.at(-1));
    const placeholder = await popup.evaluate(() => getComputedStyle(document.getElementById('search'), '::placeholder').color);
    assert.ok(contrast(rgb(placeholder), background) >= 4.5, `${scheme}, placeholder`);
    for (const selector of ['#search', '#scope', '#sort', '#export-csv', '#export-json']) {
      assert.ok(contrast(rgb(await colorOf(popup, selector, 'borderTopColor')), background) >= 3, `${scheme}, border of ${selector}`);
    }
    assert.equal(await colorOf(popup, '#search', 'backgroundColor'), backgrounds.at(-1));
    assert.equal(await colorOf(popup, '#search', 'color'), await variable(popup, '--text'));

    await popup.$$eval('#site, .export button', (all) => { for (const node of all) node.disabled = true; });
    assert.equal(await colorOf(popup, '#scope label', 'color'), await variable(popup, '--muted'));
    assert.equal(await colorOf(popup, '#export-csv', 'color'), await variable(popup, '--muted'));
    await check(`${scheme}, disabled controls`, 16);
    await popup.$$eval('#site, .export button', (all) => { for (const node of all) node.disabled = false; });

    await popup.hover('#rows li');
    assert.equal(await colorOf(popup, '#rows li', 'backgroundColor'), await variable(popup, '--hover'));
    assert.equal(await colorOf(popup, '#rows a', 'color'), await variable(popup, '--accent'));
    await check(`${scheme}, hovered row`, 16);
  }
  assert.notEqual(backgrounds[0], backgrounds[1]);

  for (const message of MESSAGES) {
    await popup.evaluate((text) => {
      document.getElementById('rows').replaceChildren();
      const node = document.getElementById('message');
      node.textContent = text;
      node.classList.remove('visually-hidden');
    }, message);
    for (const scheme of ['light', 'dark']) {
      await useScheme(popup, scheme);
      await check(`${scheme}, message`, 9);
    }
  }
});

test('the popup follows the colour scheme of the system', async (t) => {
  const harness = await useHarness(t);
  await harness.visit('shop', '/cart');
  const popup = await harness.openPopup();
  await harness.waitForRows(popup);
  const brightness = async (selector, property) =>
    (await colorOf(popup, selector, property)).match(/\d+/g).reduce((sum, value) => sum + Number(value), 0) / 3;
  for (const scheme of ['light', 'dark', 'light']) {
    await useScheme(popup, scheme);
    const background = await brightness('body', 'backgroundColor');
    const text = await brightness('#rows a', 'color');
    assert.ok(scheme === 'dark' ? background < 60 && text > 200 : background > 200 && text < 60, `${scheme}: ${background}, ${text}`);
    assert.equal(await popup.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), scheme === 'dark');
  }
});
