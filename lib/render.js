import { formatVisitTime } from './time.js';

// Appends one row per history item; the caller clears the list.
export function renderRows(list, items) {
  for (const { url, title, lastVisitTime } of items) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.dir = 'auto'; // a right-to-left title is cut at its own end
    link.title = title ? `${title}\n${url}` : url;
    link.textContent = title || url;

    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = formatVisitTime(lastVisitTime);

    const row = document.createElement('li');
    row.append(link, time);
    list.append(row);
  }
}
