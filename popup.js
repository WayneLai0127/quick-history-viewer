import { renderRows } from './lib/render.js';
import { siteOf } from './lib/site.js';

const listed = [];

async function updateHistory() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  listed.push(...await chrome.history.search({ text: siteOf(tab.url), maxResults: 20, startTime: 0 }));
  renderRows(document.getElementById('historyTable'), listed);
}

console.log('tracker activated!');
document.addEventListener('DOMContentLoaded', updateHistory);
chrome.commands.onCommand.addListener(updateHistory);
