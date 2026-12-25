import { formatVisitTime } from './time.js';

// Appends one row per history item; the caller clears the table.
// Adding rows one by one puts each in its own <tbody>, which the row styles depend on.
export function renderRows(table, items) {
  for (const { url, title, lastVisitTime } of items) {
    table.innerHTML += `<tr class='active-row'>
		<td><a href=${url} target='_blank'>${formatVisitTime(lastVisitTime)}</a> ${title}</td>
		</tr>`;
  }
}
