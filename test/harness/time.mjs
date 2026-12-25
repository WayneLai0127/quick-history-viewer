// True when `text` shows the local date and time of `ms` in `timeZone`, in any common en-US format.
// Pass text without titles or URLs, because their digits would count too.
export function showsLocalTime(text, ms, timeZone) {
  const parts = (options) => Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(ms).map((p) => [p.type, p.value]),
  );
  const { hour, minute } = parts({ hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  const { month, day } = parts({ month: 'numeric', day: 'numeric' });
  const { month: name } = parts({ month: 'short' });

  const time = text.match(/(?<!\d)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([AP])\.?M\b)?/i);
  if (!time) return false;
  const half = time[3]?.toUpperCase();
  const shownHour = half ? (Number(time[1]) % 12) + (half === 'P' ? 12 : 0) : Number(time[1]);
  if (shownHour !== Number(hour) || time[2] !== minute) return false;

  const date = text.replace(time[0], ' ');
  const numbers = (date.match(/\d+/g) ?? []).map(Number);
  const dayAt = numbers.indexOf(Number(day));
  if (dayAt < 0) return false;
  numbers.splice(dayAt, 1);
  return numbers.includes(Number(month)) || new RegExp(`\\b${name}`, 'i').test(date);
}
