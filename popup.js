import { renderRows } from './lib/render.js';
import { siteOf } from './lib/site.js';

async function updateHistory() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const items = await chrome.history.search({ text: siteOf(tab.url), maxResults: 20, startTime: 0 });
  const table = document.getElementById('historyTable');
  table.replaceChildren();
  renderRows(table, items);
}

document.addEventListener('DOMContentLoaded', updateHistory);
