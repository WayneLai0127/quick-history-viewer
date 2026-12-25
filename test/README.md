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
| Launch options | `extensionPath`, `timezone`, `locale` (default `en-US`), `headless`, `scrollbars` (not hidden), `args`, `env` |
| A scrollbar that takes space, as on Windows | `extensionPath: extensionWithWideScrollbar(), scrollbars: true` |
| Contrast of all visible text | `textContrasts(popup)`. It does not see placeholders |
| `shop.localhost:<port>`, for queries | `harness.sites.host('shop')` |
| Text on a local page (JSON, a manifest) | `page.goto(harness.sites.textPage(heading, text))` |
| Several tabs | `visit(…, { page })`, then `openPopup(page)`. Any page works, also `about:blank` |
| Rows shown now, possibly none | `harness.readRows(popup)` |
| Errors in the popup | `harness.popupErrors(popup)` |
| What Chrome recorded | `harness.history(popup, text)` |
| A tab opened by a click or key | `harness.waitForNewPage(() => popup.keyboard.press('Enter'))` |
| A file the popup saves | `harness.download(() => popup.click('#export-csv'))` gives `{ name, bytes, text }`. Nothing reaches the real Downloads folder |
| The message below the rows, `''` while rows are shown | `harness.readMessage(popup)`, `harness.waitForMessage(popup, text)` |
| Escape as from a real keyboard | `harness.pressEscape(popup)`. Only this one can close the popup. Tried on macOS only. To prove that it arrived, press it again and check that the popup closes |
| Dark mode | `popup.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])` |
| Compare a shown time with the true one | `showsLocalTime(text, ms, timeZone)`. Pass the date and time only: other digits in the text count too |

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
- In each harness only the front tab and the popup can be recorded. Call `page.bringToFront()` to switch tabs.
- A tab with no site, such as `about:blank`, cannot be recorded. Record the popup alone and name the tab in the caption.
- Recordings are public and the recorder cannot check text: never put paths, usernames or real data on a `textPage`.
- A clip is at most 1040px wide in total, with 20px around each page. The site tab is 600px wide.
- `startHarness` uses the time zone `America/New_York` here unless you pass one, because recordings are public.
- `origin/main` moves. After your PR is merged, a "before" recorded from it is no longer the old version.

## Publishing the evidence

Recordings go on the orphan branch `pr-evidence`, in a folder named after the PR branch.

```bash
name=baseline-bugs
branch=$(git branch --show-current)
dir=$(mktemp -d)/pr-evidence
git fetch origin pr-evidence &&
git worktree add --detach "$dir" origin/pr-evidence &&
mkdir -p "$dir/$branch" && cp evidence/$name.* "$dir/$branch/" &&
git -C "$dir" add "$branch" && git -C "$dir" commit -m "evidence: $branch" &&
git -C "$dir" push origin HEAD:pr-evidence
```

If the push is rejected, another PR published first. Merge and push again; never force push:

```bash
git -C "$dir" fetch origin pr-evidence && git -C "$dir" merge --no-edit FETCH_HEAD && git -C "$dir" push origin HEAD:pr-evidence
```

After the push has succeeded, print the URL for the PR body and check that it loads. The webm is next to it.

```bash
url="https://raw.githubusercontent.com/WayneLai0127/quick-history-viewer/$(git -C "$dir" rev-parse HEAD)/$branch/$name.gif"
echo "$url" && curl -sfI "$url" | grep -i content-type
git worktree remove "$dir"
```
