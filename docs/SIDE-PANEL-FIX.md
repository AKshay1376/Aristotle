# Canonical Chrome Side Panel fix — 2026-10-01

> Historical report. Step 20B subsequently made the floating workspace primary again, with the native panel retained as an explicit fallback/debug surface. See [the current report](FLOATING-WORKSPACE-20B.md).

## 1. Root cause

The manifest already had `side_panel.default_path = index.html` and no `action.default_popup`. The previous floating-workspace migration disabled native toolbar behavior, registered an action listener that toggled an injected page workspace, and also retained the independent native panel. Every supported page mounted a launcher; opening it loaded `floating.html` with another instance of App. Thus both full interfaces could exist at once. This was page injection, not a conventional Chrome action popup.

## 2. Manifest

- Action title is `Open Aristotle`; existing icons, permissions, HTTP/HTTPS host permissions and `side_panel.default_path = index.html` remain.
- No `default_popup` and no web-accessible resources. Removed exposure of `floating.html` and UI asset globs.
- Existing shortcut IDs and assignments are retained. Both descriptions now say `Open Aristotle side panel`.

## 3. Service worker

`extension/sidePanel.ts` configures `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` once per worker startup. Chrome owns toolbar behavior; there is no competing `action.onClicked` listener.

Both existing keyboard commands call `sidePanel.open({ windowId })` immediately during the gesture. The global window panel keeps the same path across source tabs. No command injects scripts, messages a floating host, creates a tab/window, rewrites panel options, or resets application state. Actual Chrome API failures remain logged.

This follows [Chrome's Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel). Native toolbar behavior can toggle panel visibility; it never creates a floating interface.

## 4. Removed legacy entry

Removed `floating.html`, `extension/floatingWorkspace.ts`, all six `src/floating/` implementation files and the floating-specific test suite. Removed the floating Vite entry, frame sender privilege, frame-only App/Header variants, compact-mode view reset, and host-tab binding option. The only React entry is the existing `src/main.tsx` loaded by `index.html`.

There were no `popup.html`, `popup.tsx`, `popup.js` or `Popup.tsx` entries to retain. Existing unused layout preferences are left alone; no business/user storage is deleted.

## 5. Content scripts and state

Content scripts now perform extraction and source notifications only. Removed full-panel mounting and floating-control message handling. The existing runtime context guard, observer debounce, source cache, change listener, SPA notices and idle invalidation timer remain. Invalid context disconnects the observer, clears timers and removes listeners once without error spam.

The small exclusion helper moved to `src/content/uiIsolation.ts`. It still ignores the old `#aristotle-root` until existing tabs are refreshed, preventing obsolete UI from contaminating source extraction.

The side panel continues detecting its window's active tab and updating title/URL/favicon/page type on activation, navigation, reload and content notices. YouTube metadata/transcripts, articles, X and products keep their existing extraction and messaging pipelines.

Opening the panel does not reset Current/Saved/Projects/Memory selection or Ask state while its document remains alive. Existing Saved/Projects/active-Project storage and analysis session caches remain. If Chrome unloads the panel on close, extension reload or browser restart, a fresh mount detects the live tab and restores persisted data; transient selected view, drafts and Ask conversation can reset under that existing lifecycle. No new conversation persistence was added.

## 6. Files changed

Added:

- `extension/sidePanel.ts`
- `src/content/uiIsolation.ts` (moved exclusion logic)
- `tests/side-panel.test.mjs`
- `docs/SIDE-PANEL-FIX.md`

Modified:

- `extension/background.ts`, `extension/manifest.json`
- `vite.config.ts`
- `src/App.tsx`, `src/components/Header.tsx`, `src/hooks/useCurrentPage.ts`
- `src/browser/messageSender.ts`
- `src/content/contentScript.ts`, `src/content/extractPageContent.ts`
- `tests/content-context.test.mjs`, `tests/security.test.mjs`, `tests/credential-scan.mjs`
- `README.md`, `docs/FLOATING-WORKSPACE.md` (marked historical)

Deleted:

- `floating.html`, `extension/floatingWorkspace.ts`
- `src/floating/{layout,isolation,protocol,mount,main,shellStyles}` with their original `.ts` / `.tsx` extensions
- `tests/floating-workspace.test.mjs`

Generated: refreshed `dist`, `dist-production` and `server-dist`. Backend/provider/transcript/schema source, dependencies and real environment files were unchanged.

## 7. Validation

- TypeScript passed.
- All **225 tests passed**. Five new tests cover native toolbar configuration; both shortcuts opening the same window panel synchronously, including protected pages; repeated actions without injection/state writes; genuine failure reporting; one UI entry; active source mount/reopen, tab changes, SPA notices, reload and listener cleanup. Security tests now reject even a well-formed obsolete floating-frame sender. Context tests cover idle polling cleanup.
- Development build passed: `npm run build`.
- Production build passed: `npm run build:production`, using command-scoped public CI placeholders. This validates compilation, not a configured production deployment; real `.env` was untouched.
- Development and production server smoke tests passed.
- Both credential/build scans passed (9 files each, including the server output). No configured secrets, key patterns, environment files, source maps or remote executable HTML scripts; all manifest assets exist.
- `dist` and `dist-production` contain `index.html`, native panel assets, service worker, extraction content script, manifest and icon. Neither contains `floating.html`, popup entries or floating bundles.

Live Chrome acceptance is not claimed by these automated checks. Use the checklist below after loading the rebuilt extension.

## 8. One-instance rule and Chrome retest

The rebuilt extension exposes one full application entry: the native window side panel. No action popup, page launcher, page frame or application-injection path is shipped. After reloading the extension and refreshing existing tabs, there is no second full UI entry available from toolbar or keyboard interactions.

1. In `chrome://extensions`, reload Aristotle pointing to this project's **dist** folder. Refresh all existing source tabs so previous content scripts/page roots disappear. No AI server restart is needed for this UI change.
2. On a captioned YouTube watch page, click the toolbar icon. Check exactly one native panel, video title and transcript status. Repeat the click while open: Chrome may toggle the native panel, but no overlay/launcher should appear. Navigate to another video using YouTube's SPA and check the new source.
3. Open a readable article and a product page (Amazon/Flipkart). Check only the native panel, correct source and content readiness. Exercise the existing Understand/Save/Apply/Ask flows with the existing configured server if needed.
4. Select Saved, Projects or Memory and an active Project. Open the panel via Alt+A / Alt+Shift+A while it is already visible: existing state should stay. Switch tabs in the same window and check Current follows the active source.
5. Close/reopen through Chrome. Check live source and persisted Saved/Projects/active Project reload; transient conversation/view is subject to Chrome document lifecycle as described above.
6. Reload the extension again while source tabs remain open. Check no context-invalidation spam, then refresh the tabs and verify the native toolbar behavior again. Try `chrome://extensions`: the panel can open and source shows Page unavailable without page injection.
