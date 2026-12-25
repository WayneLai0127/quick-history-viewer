# Tests and recordings

Needs Google Chrome (or `CHROME_PATH`), Node 24.19 or newer, and ffmpeg for recordings.
Chrome always runs with a throwaway profile, on synthetic `http://<name>.localhost:<port>` sites.

```bash
npm ci
npm test
```

## Writing a test

```js
import { useHarness } from './harness/index.mjs';

test('…', async (t) => {
  const harness = await useHarness(t, { timezone: 'Pacific/Kiritimati' }); // all options are optional
  await harness.visit('shop', '/cart', { title: 'Shopping cart' });       // a real visit, recorded by Chrome
  const popup = await harness.openPopup();                                // the real toolbar popup, a puppeteer Page
  const rows = await harness.waitForRows(popup, (all) => all.length === 1);
});
```

| Need | Use |
| --- | --- |
| Launch options | `extensionPath`, `timezone`, `locale` (default `en-US`), `headless`, `args`, `env` |
| `shop.localhost:<port>`, for queries | `harness.sites.host('shop')` |
| Text on a local page (JSON, command output) | `page.goto(harness.sites.textPage(heading, text))` |
| Several tabs | `visit(…, { page })`, then `openPopup(page)`. Any page works, also `about:blank` |
| Rows shown now, possibly none | `harness.readRows(popup)` |
| Errors in the popup | `harness.popupErrors(popup)` |
| What Chrome recorded | `harness.history(popup, text)` |
| A tab opened by a click or key | `harness.waitForNewPage(() => popup.keyboard.press('Enter'))` |
| Dark mode | `popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])` |
| Compare a shown time with the true one | `showsLocalTime(text, ms, timeZone)` |

- The popup has no rows when it opens. Before asserting that something is absent, wait for a row or text that must be there.
- If you change the row markup, change `ROW_SELECTOR` in `harness/index.mjs`.
- Visits are always "now". Test other dates in unit tests.
- Headless Chrome shows no save dialog, and the keyboard shortcut that opens the popup cannot be tested here.
- Do not add a file or folder starting with `_` to the repository root: Chrome then refuses the extension.

`bugs/` holds one file per known bug, marked `expectFailure`. When you fix a bug its test starts to fail with
"expected to fail but passed": remove the `expectFailure` option and keep the assertions.

## Recording a scenario

```bash
npm run record -- baseline-bugs
```

This records `scenarios/baseline-bugs.mjs` to `evidence/baseline-bugs.webm`, `.gif` and `.json` (with the commit SHA).
The working tree must be clean; `--allow-dirty` is for drafts.

To add one, create `scenarios/<name>.mjs`:

```js
export default async function ({ startHarness, clip, extensionAt }) {
  const before = await startHarness({ extensionPath: extensionAt('origin/main') }); // the extension at a git ref
  const after = await startHarness();
  for (const [name, harness] of Object.entries({ Before: before, After: after })) {
    await harness.visit('shop', '/cart', { title: 'Shopping cart' });
    const popup = await harness.openPopup();
    await harness.waitForRows(popup);
    // Records the pages side by side while the function runs, then holds for `hold` seconds (default 3).
    await clip([harness.page, popup], { caption: `${name}: …`, hold: 2 }, async () => { /* act on camera */ });
  }
}
```

- Only the harness's own popup and its own localhost pages can be recorded. Anything else stops the recording and nothing is saved.
- A clip is at most 1000px wide in total, with 20px around each page. The site tab is 600px wide.
- `startHarness` uses the time zone `America/New_York` here unless you pass one, because recordings are public.
- `origin/main` moves. After your PR is merged, a "before" recorded from it is no longer the old version.

## Publishing the evidence

Recordings go on the orphan branch `pr-evidence`, in a folder named after the PR branch.

```bash
branch=$(git branch --show-current)
git fetch origin pr-evidence
git worktree add --detach /tmp/pr-evidence origin/pr-evidence
mkdir -p "/tmp/pr-evidence/$branch" && cp evidence/<name>.* "/tmp/pr-evidence/$branch/"
cd /tmp/pr-evidence && git add . && git commit -m "evidence: $branch" && git push origin HEAD:pr-evidence
git rev-parse HEAD   # use this SHA in the URLs
```

If the push is rejected, run `git fetch origin pr-evidence && git merge origin/pr-evidence` and push again. Never force push.
Then embed `https://raw.githubusercontent.com/WayneLai0127/quick-history-viewer/<sha>/<branch>/<name>.gif`, check that it
loads, link the webm the same way, and remove the worktree with `git worktree remove /tmp/pr-evidence`.
