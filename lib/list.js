function decoded(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return ''; // a stray % in the address
  }
}

const texts = new WeakMap(); // keeps typing fast in a history of 100,000 pages

function searchText(item) {
  let text = texts.get(item);
  if (text === undefined) {
    const { title, url } = item;
    text = `${title ?? ''}\n${url}\n${url.includes('%') ? decoded(url) : ''}`.toLowerCase();
    texts.set(item, text);
  }
  return text;
}

// The first `limit` items whose title or URL contains every word of `query`, in the given order.
export function listed(items, { query = '', limit = 20 } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (item) => words.every((word) => searchText(item).includes(word));
  return (words.length ? items.filter(matches) : items).slice(0, limit);
}
