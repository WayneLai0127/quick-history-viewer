// The host and port of a web page, without a leading "www.". Undefined for anything that is not a web page.
export function siteOf(url) {
  if (!URL.canParse(url)) return undefined;
  const { protocol, host } = new URL(url);
  return /^https?:$/.test(protocol) ? host.replace(/^www\./, '') : undefined;
}

const newestFirst = (items) => items.sort((a, b) => b.lastVisitTime - a.lastVisitTime);

// The history items of `site`, a value from siteOf, newest first.
export const itemsOfSite = (items, site) => newestFirst(items.filter((item) => siteOf(item.url) === site));

// The history items of all sites, newest first. The popup cannot open other addresses, such as local files.
export const webPages = (items) => newestFirst(items.filter((item) => siteOf(item.url)));
