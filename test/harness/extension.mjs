import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const temporary = [];
process.once('exit', () => temporary.forEach((directory) => rmSync(directory, { recursive: true, force: true })));

// Removed when the process exits.
export function temporaryDirectory() {
  const directory = mkdtempSync(path.join(tmpdir(), 'qhv-'));
  temporary.push(directory);
  return directory;
}

// Unpacks the extension as it was at a git ref, for before/after recordings.
export function extensionAt(ref = 'origin/main') {
  const directory = temporaryDirectory();
  const archive = execFileSync('git', ['archive', '--format=tar', ref], { cwd: repoRoot, maxBuffer: 2 ** 28 });
  execFileSync('tar', ['-xf', '-', '-C', directory], { input: archive });
  return directory;
}

export const readManifest = (directory) => JSON.parse(readFileSync(path.join(directory, 'manifest.json'), 'utf8'));

const matches = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const iconFiles = (icons) => (typeof icons === 'string' ? [icons] : Object.values(icons ?? {}));

function linkedFiles(file, text) {
  if (file.endsWith('.html')) return matches(text.replace(/<!--[\s\S]*?-->/g, ''), /<(?:script|link|img)\b[^>]*?\b(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi);
  if (/\.m?js$/.test(file)) return matches(text, /^\s*(?:import|export)\b[^'";]*?['"](\.{1,2}\/[^'"]+)['"]/gm);
  if (file.endsWith('.css')) return matches(text, /(?:url\(\s*|@import\s+)["']?([^"')\s]+)/g);
  return [];
}

// Files used by the manifest, followed through HTML, CSS and static imports.
export function referencedFiles(directory) {
  const manifest = readManifest(directory);
  const queue = [
    ...iconFiles(manifest.icons),
    ...iconFiles(manifest.action?.default_icon),
    manifest.action?.default_popup,
    manifest.background?.service_worker,
    manifest.options_page,
    manifest.options_ui?.page,
    ...(manifest.content_scripts ?? []).flatMap((script) => [...(script.js ?? []), ...(script.css ?? [])]),
  ].filter(Boolean).map((file) => path.posix.normalize(file));

  const found = new Set();
  while (queue.length) {
    const file = queue.pop();
    if (found.has(file)) continue;
    found.add(file);
    const absolute = path.join(directory, file);
    if (!/\.(html|m?js|css)$/.test(file) || !existsSync(absolute)) continue;
    for (const link of linkedFiles(file, readFileSync(absolute, 'utf8'))) {
      if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(link)) continue;
      const target = link.replace(/[?#].*$/, '');
      queue.push(target.startsWith('/') ? target.slice(1) : path.posix.join(path.posix.dirname(file), target));
    }
  }
  return [...found].sort();
}

export const missingFiles = (directory) =>
  referencedFiles(directory).filter((file) => !existsSync(path.join(directory, file)));

// A copy of the extension whose popup has a 15px scrollbar that takes space, as on Windows.
export function extensionWithWideScrollbar() {
  const directory = temporaryDirectory();
  for (const file of ['manifest.json', ...referencedFiles(repoRoot)]) cpSync(path.join(repoRoot, file), path.join(directory, file));
  appendFileSync(path.join(directory, 'popup.css'), '::-webkit-scrollbar { width: 15px; background: #ddd; } ::-webkit-scrollbar-thumb { background: #888; }');
  return directory;
}
