import { listed } from './lib/list.js';
import { renderRows } from './lib/render.js';
import { itemsOfSite, siteOf } from './lib/site.js';

// The search also finds subdomains and pages that only mention the site. A low limit would let those crowd out the site itself.
const MAX_RESULTS = 100_000;

const search = document.getElementById('search');
let tabSite;
let runs = 0;
let loaded;

// Read once: the popup loses access to the address when the tab moves to another origin.
async function readTabSite() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return siteOf(tab?.url);
}

async function load() {
  const run = ++runs;
  let items = [];
  let text = '';
  try {
    const site = await (tabSite ??= readTabSite());
    if (site) {
      items = itemsOfSite(await chrome.history.search({ text: site, maxResults: MAX_RESULTS, startTime: 0 }), site);
      if (!items.length) text = 'No history for this site';
    } else {
      text = 'This page has no site history';
    }
  } catch (error) {
    console.error(error);
    text = 'History could not be loaded';
  }
  if (run !== runs) return; // a newer run has started
  loaded = { items, text };
  show();
}

// Shows the loaded items that match the search field.
function show() {
  if (!loaded) return;
  const items = listed(loaded.items, { query: search.value });
  const list = document.getElementById('rows');
  list.replaceChildren();
  renderRows(list, items);
  const message = document.getElementById('message');
  message.textContent = loaded.text || (items.length ? '' : 'No matching pages');
  message.hidden = !message.textContent;
}

// Unfinished input of an input method is not searched for.
search.addEventListener('input', (event) => event.isComposing || show());
search.addEventListener('compositionend', show);
document.addEventListener('DOMContentLoaded', load);
