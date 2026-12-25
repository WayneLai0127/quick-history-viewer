import { siteOf } from './site.js';
import { formatVisitTime } from './time.js';

function textOf(className, text) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

// Appends one row per history item; the caller clears the list.
export function renderRows(list, items, { withSite = false } = {}) {
  for (const { url, title, lastVisitTime, visitCount } of items) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.dir = 'auto'; // a right-to-left title is cut at its own end
    link.title = title ? `${title}\n${url}` : url;
    link.textContent = title || url;

    const details = [textOf('time', formatVisitTime(lastVisitTime))];
    if (visitCount) details.push(textOf('visits', visitCount === 1 ? '1 visit' : `${visitCount.toLocaleString('en-US')} visits`));
    if (withSite) details.push(textOf('site', siteOf(url)));
    const meta = textOf('meta', '');
    meta.append(...details.flatMap((detail, i) => (i ? [' · ', detail] : [detail])));
    link.ariaDescription = details.map((detail) => detail.textContent).join(', '); // instead of the tooltip, which repeats the title

    const row = document.createElement('li');
    row.append(link, meta);
    list.append(row);
  }
}
