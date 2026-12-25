import { renderRows } from './lib/render.js';
import { itemsOfSite, siteOf } from './lib/site.js';

// The search also finds subdomains and pages that only mention the site. A low limit would let those crowd out the site itself.
const MAX_RESULTS = 100_000;

async function updateHistory() {
  let items = [];
  let text = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const site = siteOf(tab?.url);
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

  // No await below, so that overlapping runs cannot mix.
  const table = document.getElementById('historyTable');
  table.replaceChildren();
  renderRows(table, items);
  const message = document.getElementById('message');
  message.textContent = text;
  message.hidden = !text;
}

document.addEventListener('DOMContentLoaded', updateHistory);
