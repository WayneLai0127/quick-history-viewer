import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { temporaryDirectory } from './extension.mjs';

// A small extension with its own popup, for testing the harness itself. Returns its folder.
export function fixtureExtension({ body = '', script = '', files = {} }) {
  const directory = temporaryDirectory();
  const all = {
    'manifest.json': JSON.stringify({
      manifest_version: 3, name: 'fixture', version: '1', permissions: ['tabs', 'history'], action: { default_popup: 'popup.html' },
    }),
    'popup.html': `<!doctype html><body style="margin:0;width:200px">${body}<script src="popup.js"></script>`,
    'popup.js': script,
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    writeFileSync(path.join(directory, file), text);
  }
  return directory;
}
