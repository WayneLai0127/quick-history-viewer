// npm run record -- <scenario> [--allow-dirty]
// Records test/scenarios/<scenario>.mjs to evidence/<scenario>.webm, .gif and .json. See test/README.md.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { extensionAt, repoRoot } from '../test/harness/extension.mjs';
import { startRecorder } from '../test/harness/recorder.mjs';

const GIF_LIMIT = 5 * 1024 * 1024;

const { values, positionals: [name] } = parseArgs({
  allowPositionals: true,
  options: { 'allow-dirty': { type: 'boolean', default: false } },
});
const scenarios = path.join(repoRoot, 'test', 'scenarios');
const names = readdirSync(scenarios).filter((file) => file.endsWith('.mjs')).map((file) => file.slice(0, -4));
if (!names.includes(name)) {
  console.error(`Usage: npm run record -- <scenario> [--allow-dirty]\nScenarios: ${names.join(', ')}`);
  process.exit(1);
}

const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
const head = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain') !== '';
if (dirty && !values['allow-dirty']) {
  console.error('Commit your changes first, so that the recording matches a commit (or pass --allow-dirty).');
  process.exit(1);
}

const base = path.join(repoRoot, 'evidence', name);
for (const extension of ['webm', 'gif', 'json']) {
  if (existsSync(`${base}.${extension}`)) rmSync(`${base}.${extension}`);
}

const { default: scenario } = await import(pathToFileURL(path.join(scenarios, `${name}.mjs`)));
const recorder = await startRecorder();
try {
  await scenario({ startHarness: recorder.startHarness, clip: recorder.clip, extensionAt });
  const { webm, gif } = recorder.save(base);
  const { size } = statSync(gif);
  writeFileSync(`${base}.json`, `${JSON.stringify({ scenario: name, head, dirty, recordedAt: new Date().toISOString(), gifBytes: size }, null, 2)}\n`);
  console.log(`${webm}\n${gif} (${(size / 1024).toFixed(0)} KB)\nRecorded at ${head}${dirty ? ' with uncommitted changes' : ''}`);
  if (size > GIF_LIMIT) throw new Error('The GIF is over 5 MB and may not load in a PR. Shorten the clips.');
} finally {
  await recorder.close();
}
