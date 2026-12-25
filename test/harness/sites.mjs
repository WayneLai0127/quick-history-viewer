import http from 'node:http';

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const layout = (title, body) => `<!doctype html><meta charset="utf-8"><title>${escape(title)}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; margin: 28px; color: #222; background: #fff; }
  h1 { font-size: 24px; margin: 0 0 8px; }
  code, pre { font: 14px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; white-space: pre-wrap; }
</style>
${body}`;

const visitPage = (title, url) => layout(title, `
<h1>${escape(title)}</h1>
<code>${escape(url)}</code>
<p>Opened at <strong id="opened"></strong></p>
<script>
  document.getElementById('opened').textContent = new Date().toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZoneName: 'longOffset',
  }) + ' (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ')';
</script>`);

// Serves any http://<name>.localhost:<port>/<path>. Nothing leaves the machine.
export async function startSites() {
  const titles = new Map();
  const texts = [];
  const server = http.createServer((request, response) => {
    const url = `http://${request.headers.host}${request.url}`;
    const text = request.headers.host.startsWith('text.localhost:') && texts[request.url.slice(1)];
    response.setHeader('content-type', 'text/html; charset=utf-8');
    if (request.url === '/favicon.ico') response.writeHead(204).end();
    else if (text) response.end(layout(text.heading, `<h1>${escape(text.heading)}</h1><pre>${escape(text.body)}</pre>`));
    else response.end(visitPage(titles.get(url) ?? `Page ${request.url}`, url));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const host = (name) => `${name}.localhost:${port}`;

  return {
    port,
    host,
    // URL of a page; `title` may hold any text, including HTML.
    page(name, path = '/', { title } = {}) {
      const { href } = new URL(path, `http://${host(name)}`);
      if (title !== undefined) titles.set(href, title);
      return href;
    },
    // URL of a page that shows plain text, for recording things that are not web pages.
    textPage(heading, body) {
      return `http://${host('text')}/${texts.push({ heading, body }) - 1}`;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
