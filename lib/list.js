function decoded(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return ''; // a stray % in the address
  }
}

// The first `limit` items whose title or URL contains every word of `query`, in the given order.
export function listed(items, { query = '', limit = 20 } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = ({ title, url }) => {
    const text = `${title ?? ''}\n${url}\n${decoded(url)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return (words.length ? items.filter(matches) : items).slice(0, limit);
}
