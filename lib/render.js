import { formatVisitTime } from './time.js';

// Appends one row per history item; the caller clears the table.
// Each row has its own <tbody>, which the row styles depend on.
export function renderRows(table, items) {
  for (const { url, title, lastVisitTime } of items) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.textContent = title || url;

    const row = table.createTBody().insertRow();
    row.className = 'active-row';
    row.insertCell().append(`${formatVisitTime(lastVisitTime)} `, link);
  }
}
