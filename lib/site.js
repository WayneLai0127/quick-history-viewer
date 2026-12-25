// The host and port of a web page, without a leading "www.". Undefined for anything that is not a web page.
export function siteOf(url) {
  if (!URL.canParse(url)) return undefined;
  const { protocol, host } = new URL(url);
  return /^https?:$/.test(protocol) ? host.replace(/^www\./, '') : undefined;
}

// The history items of `site`, a value from siteOf, newest first.
export const itemsOfSite = (items, site) => items
  .filter((item) => siteOf(item.url) === site)
  .sort((a, b) => b.lastVisitTime - a.lastVisitTime);
