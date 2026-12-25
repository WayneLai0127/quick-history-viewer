// The host and port of a URL. Undefined when the URL has none, such as about:blank.
export const siteOf = (url) => url.split('/')[2];
