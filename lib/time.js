// The local date and time of a visit, in the browser's language. The year is shown when it is not the current one.
// The options are for tests: by default the browser's language and time zone apply.
export function formatVisitTime(ms, { now = Date.now(), locale, timeZone } = {}) {
  if (!Number.isFinite(ms)) return ''; // Intl would show the current time for undefined
  const format = (time, options) => new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(time);
  const year = { year: 'numeric' };
  return format(ms, {
    ...(format(ms, year) !== format(now, year) && year),
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
