const COLUMNS = ['title', 'url', 'lastVisit', 'visits'];

function isoTime(ms) {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const records = (items) => items.map(({ title, url, lastVisitTime, visitCount }) => ({
  title: title ?? '',
  url,
  lastVisit: isoTime(lastVisitTime),
  visits: visitCount ?? null,
}));

export const toJson = (items) => `${JSON.stringify(records(items), null, 2)}\n`;

// A spreadsheet would run a cell that starts with one of these as a formula.
const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
const line = (values) => `${values.map(cell).join(',')}\r\n`;

// Starts with a byte order mark: without it Excel garbles titles that are not English.
export const toCsv = (items) =>
  `\ufeff${line(COLUMNS)}${records(items).map((record) => line(COLUMNS.map((column) => record[column]))).join('')}`;
