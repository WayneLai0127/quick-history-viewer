import assert from 'node:assert/strict';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { extensionAt, missingFiles, readManifest, referencedFiles, repoRoot, temporaryDirectory } from './harness/extension.mjs';
import { fixtureExtension } from './harness/fixture-extension.mjs';

test('the manifest is version 3 and has the required fields', () => {
  const manifest = readManifest(repoRoot);
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.name);
  assert.match(manifest.version, /^\d+(\.\d+){0,3}$/);
  assert.ok(manifest.action.default_popup);
});

test('the name and the tooltip are Quick History Viewer', () => {
  const { name, action } = readManifest(repoRoot);
  assert.deepEqual([name, action.default_title], ['Quick History Viewer', 'Quick History Viewer']);
});

test('the title of the popup document is the name of the extension', () => {
  const { name, action } = readManifest(repoRoot);
  const [, title] = readFileSync(path.join(repoRoot, action.default_popup), 'utf8').match(/<title>(.*?)<\/title>/);
  assert.equal(title, name);
});

test('the manifest, the package and its lock file have the same version', () => {
  const [{ version }, lock] = ['package.json', 'package-lock.json'].map((file) => JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8')));
  assert.deepEqual([version, lock.version, lock.packages[''].version], Array(3).fill(readManifest(repoRoot).version));
});

test('the files the README shows or links to exist', () => {
  const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
  const files = [...readme.matchAll(/\]\(([^)]+)\)|\bsrc="([^"]+)"/g)].map(([, link, image]) => link ?? image).filter((link) => !/^[a-z]+:/.test(link));
  assert.ok(files.length > 0);
  assert.deepEqual(files.filter((file) => !existsSync(path.join(repoRoot, file))), []);
});

test('the extension only searches the history, and uses no known way to send or store data', () => {
  for (const file of referencedFiles(repoRoot).filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(path.join(repoRoot, file), 'utf8');
    assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|chrome\.storage|(local|session)Storage|indexedDB|document\.cookie|new Image\b/, file);
    assert.deepEqual([...code.matchAll(/chrome\.history\b(?!\.search\()/g)].map(({ index }) => index), [], file);
  }
});

test('Alt+1 opens the popup and there is no other command', () => {
  assert.deepEqual(readManifest(repoRoot).commands, { _execute_action: { suggested_key: { default: 'Alt+1' } } });
});

test('the extension asks only for history and the tab it is opened on', () => {
  const { permissions, host_permissions: hosts, optional_permissions: optional, optional_host_permissions: optionalHosts } = readManifest(repoRoot);
  assert.deepEqual([permissions, hosts, optional, optionalHosts], [['activeTab', 'history'], undefined, undefined, undefined]);
});

test('every icon is a PNG of the size it is listed under', () => {
  const { icons, action } = readManifest(repoRoot);
  for (const set of [icons, action.default_icon]) {
    assert.deepEqual(Object.keys(set), ['16', '48', '128']);
    for (const [size, file] of Object.entries(set)) {
      const png = readFileSync(path.join(repoRoot, file));
      assert.equal(png.toString('latin1', 0, 8), '\x89PNG\r\n\x1a\n', file);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(size), Number(size)], file);
    }
  }
});

test('every file the extension refers to exists', () => {
  assert.deepEqual(missingFiles(repoRoot), []);
});

test('a missing file is reported, whichever one it is', () => {
  const files = referencedFiles(repoRoot);
  assert.ok(files.includes(path.posix.normalize(readManifest(repoRoot).action.default_popup)));
  for (const file of files) {
    const copy = temporaryDirectory();
    for (const each of ['manifest.json', ...files]) cpSync(path.join(repoRoot, each), path.join(copy, each));
    rmSync(path.join(copy, file));
    assert.ok(missingFiles(copy).includes(file), `${file} was not reported`);
  }
});

test('files are followed through HTML, CSS and static imports', () => {
  const directory = fixtureExtension({
    body: '<link rel=stylesheet href="popup.css"><img src="/logo.png"><a href="gone.html">x</a><!-- <script src="old.js"></script> -->',
    script: "import { a } from './lib/a.js';\nimport 'node-package';",
    files: {
      'popup.css': 'body { background: url("bg.png"), url(data:image/png;base64,AA) }',
      'lib/a.js': "import {\n  b,\n} from './b.js';\nexport const a = b;",
    },
  });
  assert.deepEqual(missingFiles(directory), ['bg.png', 'lib/b.js', 'logo.png']);
});

test('no root entry starts with an underscore, because Chrome then refuses the extension', () => {
  assert.deepEqual(readdirSync(repoRoot).filter((name) => name.startsWith('_') && name !== '_locales'), []);
});

test('extensionAt unpacks a complete extension from a git ref', () => {
  assert.deepEqual(missingFiles(extensionAt('HEAD')), []);
});
