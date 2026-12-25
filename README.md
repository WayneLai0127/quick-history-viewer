# Quick History Viewer

A Chrome extension that shows the pages you visited on the current site, in a small popup. Click a page to open it again in a new tab.

<img src="docs/popup.png" width="360" alt="The popup on a shop site, listing visited pages with their titles, times and number of visits">

## Install

The extension is not in the Chrome Web Store. Load it from a folder:

1. Download this repository (**Code > Download ZIP**) and unpack it, or clone it with git.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.
4. Click the puzzle icon in Chrome's toolbar and pin **Quick History Viewer**.

Keep the folder: Chrome loads the extension from it. After updating the files, click the reload button of the extension on `chrome://extensions`.

## Use

Click the toolbar icon or press **Alt+1** (**Option+1** on a Mac).

- **List:** the 20 pages you visited last, each with its title, local date and time, and number of visits. A page without a title shows its address.
- **This site / All sites:** the popup starts with the site of the current tab. On a tab that has no site, such as a new tab, it lists all sites.
- **Search:** type part of a title or address. Several words can be in any order, and all of them must match. Capital letters do not matter.
- **Recent / Most visited:** puts the latest or the most visited pages first.
- **Export:** saves the listed pages as `history.csv` or `history.json`, with title, address, time of the last visit (UTC) and number of visits.
- **Dark mode:** follows your system setting.

Search and "Most visited" look at the whole history of the chosen scope (up to its newest 100,000 pages), not only at the 20 pages shown.

### Keys

| Key | What it does |
| --- | --- |
| Type | Searches, while the search field has the focus. It has the focus when the popup opens |
| Down, Up | Move between the search field and the pages |
| Enter | Opens the focused page in a new tab |
| Escape | Clears the search. With an empty search field, closes the popup |
| Tab or Shift+Tab, then Left or Right | Reaches a switch, then changes it |

### Change the shortcut

Open `chrome://extensions/shortcuts` and set the key for **Activate the extension** under Quick History Viewer. Do the same if Alt+1 does nothing. That can happen when the extension was installed before version 2.0.0, or when another extension already uses the key.

## Permissions

| Permission | Why |
| --- | --- |
| `history` | To read the pages you visited, with their times and number of visits |
| `activeTab` | To read the address of the tab on which you open the popup, so that it knows the current site. Other tabs cannot be read |

Chrome describes the `history` permission as "Read and change your browsing history on all your signed-in devices" (see **Details** on `chrome://extensions`). Chrome offers no read-only form of it. The extension only reads the history. It sends nothing over the network and stores nothing, apart from the files you export.

## Limits

- A site is the exact host and port. Only a leading `www.` is ignored, so `docs.example.com` and `example.com` are two sites.
- At most 20 pages are listed, and an export holds only the listed pages.
- Search and "Most visited" cover the newest 100,000 pages. Older ones are left out.
- Only web pages (`http` and `https`) are listed, not local files or Chrome's own pages.
- In a CSV file, a title that looks like a formula (it starts with `=`, `+`, `-` or `@`) gets an apostrophe in front, so that a spreadsheet does not run it. JSON keeps the title as it is.
- The extension needs a recent Chrome. It was tested with Chrome 159 on macOS only.

## Develop

The extension is plain HTML, CSS and JavaScript, with no build step. The tests need Google Chrome and Node 24.19 or newer:

```bash
npm ci
npm test
```

[test/README.md](test/README.md) explains how to write tests and how to make screen recordings. Both use made-up sites and a throwaway Chrome profile, never your own history.

Contributions are welcome: fork the repository, create a branch and open a pull request.

## Contact

If you have any questions or need assistance, feel free to contact us at [fssher107@gmail.com](mailto:fssher107@gmail.com).
