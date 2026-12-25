const pad = (number) => String(number).padStart(2, '0');

// Known bug: the shown date and time are wrong (test/bugs/time.test.mjs).
export function formatVisitTime(ms) {
  const date = new Date(1000 * Math.round((ms - 315569259747) / 1000));
  const hours = (date.getUTCHours() + 18) % 24;
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}-${hours}:${pad(date.getUTCMinutes())}`;
}
