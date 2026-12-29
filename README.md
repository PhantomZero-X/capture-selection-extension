# Capture Selection

A Manifest V3 browser extension that captures **selected text** and **screenshot areas**, saves them locally, and lets you copy, download, search, and export them. No account. No server. No tracking bullshit.

## Features

- **Text selection toolbar** — highlight text on any page, then Save / Copy / Search from the floating toolbar.
- **Clipboard text** — popup **Clipboard text** button (or `Ctrl+V` inside the popup) saves whatever text is currently on your clipboard into the library, tagged "Clipboard". Explicit only: the clipboard is read on your click/paste, never automatically, and there is no clipboard-history monitoring. Saving the same text twice in a row is deduped.
- **Screenshot area capture** — drag a rectangle, get a cropped PNG that is saved and copied to your clipboard.
- **Visible-tab capture** — one click from the popup.
- **Scrolling (custom tall) capture** — drag past the bottom edge and the page auto-scrolls while you select, so one screenshot can run from top to bottom, as tall as you want. Mouse wheel works mid-drag too. Tiles are stitched into a single PNG; fixed/sticky bars are hidden during capture so they don't repeat.
- **Full-page capture** — popup button scrolls and stitches the entire page top to bottom.
- **Right-click menus** — "Save selection" on highlighted text, "Capture screenshot area" anywhere on a page.
- **Keyboard shortcuts** — `Alt+Shift+S` capture area, `Alt+Shift+T` save selection.
- **Popup library** — search, filter text vs images, copy, download, delete.
- **Export** — JSON (full data, images included as data URLs) or Markdown (images embedded).
- **Local only** — everything lives in `chrome.storage.local`. Latest 200 captures are kept.
- **Clean, modern UI** — glassmorphism in-page toolbar with smooth spring animations, a responsive popup (light/dark, segmented filters, staggered cards), focus rings, and `prefers-reduced-motion` support.

## Install (Chrome / Edge / Brave / Arc)

1. Download and unzip this project (or clone the repo).
2. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select this folder.
5. Pin **Capture Selection** to the toolbar. Done.

After editing code, hit the reload icon on the extension card at `chrome://extensions`.

## Usage

| Action | How |
|---|---|
| Save highlighted text | Select text → **Save** in the floating toolbar, right-click → *Save selection*, or `Alt+Shift+T` |
| Save clipboard text | Copy text anywhere → popup → **Clipboard text**, or press `Ctrl+V` inside the popup |
| Capture a screenshot area | Popup → **Capture area**, right-click → *Capture screenshot area*, or `Alt+Shift+S`, then drag |
| Capture the visible tab | Popup → **Visible tab** |
| Capture taller than the screen | Start the area drag, push the cursor to the bottom edge (page auto-scrolls), release where you want it to end |
| Capture the full page | Popup → **Full page (scrolling)** |
| Browse / export captures | Click the toolbar icon |

## Project structure

```
capture-selection-extension/
├── manifest.json    # MV3 manifest: permissions, commands, content script
├── background.js    # Service worker: context menus, shortcuts, screenshot crop, storage
├── content.js       # Injected UI: selection toolbar, drag overlay, toasts (Shadow DOM)
├── popup.html       # Popup markup
├── popup.css        # Popup styles (light + dark)
├── popup.js         # Popup logic: list, search, filter, copy, download, export
└── icons/           # 16 / 48 / 128 px icons
```

## How it works

- `content.js` runs in an isolated Shadow DOM so page CSS cannot break the toolbar and the toolbar cannot break the page.
- Area capture: the content script reports the dragged rectangle, the service worker calls `chrome.tabs.captureVisibleTab`, then crops with `OffscreenCanvas` scaled by `devicePixelRatio` so retina screenshots stay sharp.
- The overlay hides and waits a frame before capture, so the selection box never appears in your screenshot.
- Captures are stored in `chrome.storage.local`; the toolbar badge shows the count.

## Permissions, explained

- `storage` — save captures locally.
- `contextMenus` — right-click entries.
- `activeTab` + `scripting` — read the current selection and inject the UI into tabs opened before install.
- `downloads` — download screenshot PNGs.
- `clipboardRead` — read clipboard text, only when you click **Clipboard text** in the popup.
- `clipboardWrite` — copy text and images.
- `unlimitedStorage` — tall stitched screenshots are big; this lifts the local storage quota.
- `<all_urls>` host access — required for `captureVisibleTab` and for the selection toolbar to work on any site. Nothing is sent anywhere; there is no backend.

## Limitations

- Chrome blocks extensions on `chrome://`, the Web Store, and similar internal pages. Capture will refuse there, correctly.
- Scrolling/full-page capture scrolls the window itself; pages that scroll inside a nested container (some web apps) only capture what the window scroll reveals.
- Output is capped at 16000 device pixels per side (canvas limit). Taller selections are refused with a clear message — capture in chunks.
- Screenshots are PNG data URLs in local storage (`unlimitedStorage` permission). Export and clear occasionally anyway.
- Firefox: MV3 support differs (`background.service_worker`, `OffscreenCanvas`). This build targets Chromium browsers.

## Development

```bash
npm test   # syntax-checks every JS file and validates manifest.json
```

No build step, no dependencies. Edit, reload the extension, test like a grown-up.
