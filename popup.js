import { toCsv, toJson } from './lib/export.js';
import { listed } from './lib/list.js';
import { renderRows } from './lib/render.js';
import { itemsOfSite, siteOf, webPages } from './lib/site.js';

// The search also finds subdomains and pages that only mention the site. A low limit would let those crowd out the site itself.
const MAX_RESULTS = 100_000;
// The newest pages of all sites arrive at once, a long history takes seconds.
const QUICK_RESULTS = 1000;
// Until then the old rows stay, or the popup would shrink and grow on every switch.
const LOADING_DELAY = 150;
const NO_HISTORY = { site: 'No history for this site', all: 'No history' };

const search = document.getElementById('search');
const scopes = document.getElementById('scope').elements;
const mostVisited = document.getElementById('visited');
const exportCsv = document.getElementById('export-csv');
const exportJson = document.getElementById('export-json');
const chosenScope = () => (scopes.all.checked ? 'all' : 'site');

let tabSite;
let results = {}; // by scope: { items, partial, failed, slow }, without items while loading
let query = '';
let shown;
let shownRows = [];

// Read once: the popup loses access to the address when the tab moves to another origin.
async function readTabSite() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return siteOf(tab?.url);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

const searchHistory = (text, maxResults) => chrome.history.search({ text, maxResults, startTime: 0 });

async function start() {
  const started = results = {};
  if (!await (tabSite ??= readTabSite())) {
    scopes.site.disabled = true;
    scopes.site.parentElement.title = 'This page has no site';
    scopes.all.checked = true;
  }
  if (started === results) load();
}

// Loads the chosen scope unless that is done or under way.
async function load() {
  const scope = chosenScope();
  if (results[scope] && !results[scope].failed) return;
  const result = results[scope] = {}; // a rerun makes new ones, so a late answer cannot replace newer rows
  setTimeout(() => {
    result.slow = true;
    show();
  }, LOADING_DELAY);
  try {
    if (scope === 'site') {
      const site = await tabSite;
      result.items = itemsOfSite(await searchHistory(site, MAX_RESULTS), site);
    } else {
      const newest = await searchHistory('', QUICK_RESULTS);
      result.partial = newest.length === QUICK_RESULTS;
      result.items = webPages(newest);
      if (result.partial && result === results.all) {
        show();
        result.items = webPages(await searchHistory('', MAX_RESULTS));
        result.partial = false;
      }
    }
  } catch (error) {
    console.error(error);
    result.items ??= [];
    result.failed = true;
  }
  show();
}

// Shows what is loaded of the chosen scope, filtered and sorted as chosen.
function show() {
  const scope = chosenScope();
  const { items, partial, failed, slow } = results[scope] ?? {};
  let rows = items ? listed(items, { query, mostVisited: mostVisited.checked }) : [];
  // Part of the history is enough for the newest pages, but not to search or rank.
  const incomplete = !items || (partial && (query.trim() || mostVisited.checked || rows.length < 20));
  const loading = incomplete && !failed;
  if (loading && !slow) return;
  if (incomplete) rows = [];

  // Replacing equal rows would lose the focus or a click in progress.
  const next = JSON.stringify([scope, rows]);
  if (next !== shown) {
    shown = next;
    shownRows = rows;
    const list = document.getElementById('rows');
    list.replaceChildren();
    renderRows(list, rows, { withSite: scope === 'all' });
  }
  exportCsv.disabled = exportJson.disabled = !rows.length;

  let text = '';
  if (loading) text = 'Loading…';
  else if (failed && !rows.length) text = 'History could not be loaded';
  else if (!items.length) text = NO_HISTORY[scope];
  else if (!rows.length) text = 'No matching pages';
  const message = document.getElementById('message');
  message.textContent = text;
  message.hidden = !text;
}

function save(name, type, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
}

function applyQuery() {
  query = search.value;
  show();
}

// Unfinished input of an input method is not searched for.
search.addEventListener('input', (event) => event.isComposing || applyQuery());
search.addEventListener('compositionend', applyQuery);
document.getElementById('scope').addEventListener('change', () => {
  load();
  show();
});
document.getElementById('sort').addEventListener('change', show);
exportCsv.addEventListener('click', () => save('history.csv', 'text/csv;charset=utf-8', toCsv(shownRows)));
exportJson.addEventListener('click', () => save('history.json', 'application/json', toJson(shownRows)));
document.addEventListener('DOMContentLoaded', start);
