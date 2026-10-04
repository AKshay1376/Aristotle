# Floating Aristotle workspace

> Historical implementation, superseded by [Step 20B](FLOATING-WORKSPACE-20B.md). The current floating workspace uses the new root ID, open Shadow DOM, private extension-origin React frame and explicit native fallback. This document records the earlier implementation.

## 1. Architecture

This is a shell/browser-integration migration. The existing App and intelligence pipeline remain shared with the native side-panel entry. The content script installs the local launcher and floating controls immediately; it does not wait for AI health, Memory or Supabase. The heavy React frame loads only on first opening and stays mounted when minimized/hidden.

```text
Webpage document
  #aristotle-root (fixed, pointer-events: none)
    closed ShadowRoot
      local launcher/header/resize controls
      extension-origin floating.html frame
        #root
          closed ShadowRoot with packaged UI CSS
            shared React App bound to the host tab
```

The additional extension frame is deliberate: Shadow DOM alone is CSS/DOM encapsulation, not a private-data security boundary. Project, Saved, Memory and session data remain in the extension origin. No generic Chrome API proxy or business-data messages are added to the host page.

## 2. Files added

- `floating.html` — packaged floating frame entry.
- `src/floating/main.tsx` — authenticated frame bootstrap and React Shadow DOM mount.
- `src/floating/mount.ts` — local closed-root creation, controls, gestures, lifecycle and viewport listeners.
- `src/floating/layout.ts` — bounded preferences, supported URLs, geometry and layer token.
- `src/floating/isolation.ts` — extraction/observer root exclusion.
- `src/floating/protocol.ts` — content-host, frame-ticket and background-sender checks.
- `src/floating/shellStyles.ts` — scoped dark shell styling and reduced motion.
- `extension/floatingWorkspace.ts` — browser routing, limited layout persistence and tab-bound bootstrap.
- `tests/floating-workspace.test.mjs` — shell/geometry/security regression tests.
- `docs/FLOATING-WORKSPACE.md` — this report.

## 3. Files changed

- `extension/background.ts` — installs floating routing; caption capture, trusted storage and price alarms remain.
- `extension/manifest.json` — toolbar title, two commands and limited packaged web-accessible frame assets. Existing permissions, CSP and side-panel entry remain.
- `vite.config.ts` — builds the floating HTML entry alongside the original side-panel entry.
- `src/App.tsx` — accepts host tab/mode; Compact uses Current while Expanded retains the existing navigation.
- `src/components/Header.tsx` — avoids repeating the brand already present in the floating title bar; existing AI settings remain available.
- `src/hooks/useCurrentPage.ts` — optionally pins source detection to the host tab instead of the currently active tab in another window.
- `src/browser/messageSender.ts` — recognizes the packaged floating frame in addition to the packaged side panel.
- `src/content/contentScript.ts` — mounts the shell, processes validated controls, ignores its own UI and performs context cleanup.
- `src/content/extractPageContent.ts` — explicitly excludes `#aristotle-root`.
- `tests/content-context.test.mjs`, `tests/security.test.mjs` — observer and packaged-sender regression coverage.
- `tests/credential-scan.mjs` — verifies the exact intended web-accessible resource allowlist rather than allowing arbitrary exposure.
- `README.md` — default experience, controls and migration instructions.
- Generated `dist`, `dist-production` and `server-dist` outputs are rebuilt.

No backend source, analysis schema, provider adapter, transcript extraction, Saved/Project storage contract or Supabase migration changed. No package was added.

## 4. Shadow DOM and styles

Both roots are closed. The page-side root owns only layout controls and an extension frame. Shell CSS is installed in that root; high-priority host reset/fixed positioning and explicit shell typography avoid inherited page styles. Root pseudo-elements are suppressed within the shell stylesheet. The React frame imports the existing compiled UI styles with `?inline`, scopes root tokens to `:host` and installs them in its own shadow tree. Existing dark tokens and native controls remain independent of the site's theme and fonts. There is no new light-theme feature.

The portal audit found no React `createPortal` usage. Existing menus, tooltips and account/settings forms render inline inside the React tree, so they remain inside the frame's shadow tree. The side-panel entry still uses its existing document stylesheet.

## 5. Launcher

The 44px branded launcher defaults to bottom-right with an inset. Clicking opens the remembered mode. Pointer dragging moves it; arrow keys provide keyboard positioning. A drag suppresses the following click. Its coordinates are persisted separately from the window coordinates.

## 6. Window states

- Minimized: launcher visible, loaded frame retained but window hidden.
- Compact: Current Source, Project context, existing Understand/Ask/Save/Apply, source visuals and composer; full navigation is hidden.
- Expanded: existing Current/Saved/Projects/Memory navigation and contextual Shopping/Tracking tools. AI settings remain in the header.
- ×: hides both window and launcher until toolbar/shortcut toggles it again.
- −: minimizes back to the launcher.
- Expand/Compact: changes mode with sensible default size, without remounting App or resetting Active Project.

The shared feature components keep Normal, Simple, Framework, Concept Map, Timeline, Comparison, Process, Interactive Cards and Infographic behavior. Format changes still use the same validated local data without an AI transformation. Existing primary/contextual actions and source references stay in their feature views.

## 7. Drag/resize and viewport

Only the defined outer header and launcher start drag gestures. Header buttons are excluded; the iframe and feature text/inputs never initiate shell drag. Pointer capture keeps drag/resize working across the iframe. The bottom-right handle resizes with the pointer or arrow keys. Defaults are Compact 360×450 and Expanded 430×700. Minimums are 280×280 where the viewport permits them; on smaller viewports the viewport wins.

All updates clamp coordinates/dimensions against the current visual viewport with an inset. Window resize and visual-viewport resize/scroll handle browser sidebar changes, zoom and mobile-style viewport movement. The fixed root does not add document width. The page and App main scroll independently; existing composer remains outside App's scroll area. Opening/minimizing does not focus an input. Escape minimizes only from inside Aristotle; menu/dialog/select contexts can keep their normal Escape handling. Reduced motion disables the small entry/interaction transitions.

The single layer token `ARISTOTLE_LAYER = 1000000` controls the host z-index; it does not use the maximum integer layer.

## 8. Persistence

`aristotle_floating_layout_v1` stores only nine validated UI fields: x, y, width, height, launcherX, launcherY, mode, minimized, hidden. Values must be finite/bounded; extra business/account fields are rejected. This is a device-local UI preference shared across accounts, not Project or account data. Existing account-scoped Active Project persistence stays intact and is not copied into the layout key.

Writes are debounced, and stale content documents cannot update preferences after their tab binding changes. Restored coordinates are reclamped. A toolbar open that happens before preferences arrive preserves its open state while restoring geometry. Actual drag/resize/mode interactions take precedence over a late restore. SPA source notices do not remount or reset the shell. Minimizing/hiding retains the frame, so its existing Project and analysis state survives.

## 9. Toolbar/commands

The toolbar defaults to top-frame floating toggle on supported HTTP/HTTPS pages. Existing tabs without the new content script get the packaged content script through the existing scripting permission. A failed/negative mount response sets a small ! badge and explains the fallback in the toolbar title.

- Alt+A: floating toggle.
- Alt+Shift+A: native side-panel fallback.
- `chrome://extensions/shortcuts`: check/reassign if Chrome leaves a command unassigned due to an existing conflict.

Protected browser/Web Store URLs are rejected before injection and open the fallback from the toolbar gesture. Other injection failures, including protected document viewers, fail gracefully. The floating header's ↗ button opens the fallback from a content-script user gesture.

## 10. Extraction isolation

`#aristotle-root` is explicitly in the readable-content exclusion list. Closed shadow descendants and the iframe's separate document are not traversed by normal webpage queries/tree walking. The existing extraction cache, article/X/product routines and YouTube transcript pipeline remain separate from the shell. UI text never becomes source evidence.

## 11. Mutation isolation

The observer filters Aristotle targets and root-only additions/removals. Mixed records containing real page changes still count. Change events retargeted to Aristotle's host are ignored. Normal shadow/iframe rendering does not enter the page's light-DOM observer. Geometry/control changes cannot invalidate source extraction or start another analysis. Existing debounce/signature logic continues for real webpage and SPA changes.

## 12. Side-panel fallback

`index.html`, the original React entry and the `sidePanel` permission/default path remain. `openPanelOnActionClick` is now false; normal toolbar clicks do not need the native side panel. The fallback is available from the explicit command, Chrome's side-panel selection UI and ↗. It retains active-tab behavior; the floating frame uses host-tab behavior.

## 13. Security/lifecycle

Storage remains `TRUSTED_CONTEXTS`; content scripts do not read credentials or business storage. Bootstrap tickets are issued only to the extension's top-frame content script on a supported host. A floating frame must have the packaged extension origin/path, a matching random ticket and the same host tab before App mounts. The worker persists the binding in trusted session storage across suspension. Forged tickets, other tabs, wrong frames and stale host documents are rejected. An arbitrary external embedding does not receive the workspace's private App state. The only new content-script data responses are ticket/layout/open status, with no credentials, session tokens or Project details.

Runtime messages stay in Chrome's extension channel; no window-level message listener/proxy is introduced. The exact web-accessible allowlist is `floating.html`, `assets/*.js`, `assets/*.css` on HTTP/HTTPS. Background/content scripts, original side-panel HTML, server outputs and environment files are not web accessible. Existing CSP and origin/provider/auth validation remain.

A five-second context-validity check detects extension reload even on an idle page. The existing guard performs cleanup once: clears context/persistence/loading/debounce timers, disconnects source observers, removes viewport/pointer/change/runtime listeners, and removes the iframe/host. Pending callbacks check disposal/context before doing more work. Invalid contexts are not resurrected or repeatedly logged. Refreshing the normal webpage loads the new extension context. Genuine unrelated failures continue to be reported.

Shadow DOM is not a defense against a page deliberately removing/restyling the host or against Chrome's protected-page restrictions. The extension-origin frame protects data; fallback remains available when a page cannot host it.

## 14. Validation and limits

Verified on 2026-10-01: TypeScript passed; **235/235 tests passed** (15 new floating-workspace tests plus updated observer/sender regressions); development and production builds passed; development/Gemini and production server smoke tests passed; both credential/manifest scans passed (13 files per scan, including the server bundle); `npm audit --audit-level=low` reported **zero vulnerabilities**. Generated `dist/floating.html`, packaged floating/shared JavaScript, CSS, background/content scripts, original side-panel entry and manifest are present in both extension outputs.

Automated coverage includes root/closed shadow creation, pointer-event/style boundaries, lazy frame creation, launcher/toggle/minimize/compact/expanded/hide, mounted-frame retention, header dragging, keyboard resize, minimums/viewport clamps, preference restore/persistence, late-restore races, exclusion of business fields, root-mutation filtering, runtime invalidation cleanup, sender/ticket/tab/document validation, protected-page routing and strict build-resource exposure. Existing Active Project/account, source navigation, extraction, intelligence, visual-mode zero-network, security and backend tests remain in the suite.

Live Chrome could not be inspected: Computer Use found the installed Chrome window but stopped because it could not verify whether the current browser URL was allowed. No Chrome input, reload or website test was performed after that stop. Therefore YouTube/Wikipedia/X/Amazon/Flipkart/generic-site live compatibility and actual pointer/focus rendering remain the manual acceptance checklist below, not claimed as passed by mock tests.

Production compile verification uses public placeholder backend/Supabase values; use development `dist` for the existing local setup. Real environment credentials are not printed or changed.

The extension-frame/storage choice follows Chrome's documented [extension-origin storage behavior](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies) and [packaged web-accessible resources](https://developer.chrome.com/docs/extensions/reference/manifest/web-accessible-resources). Explicit fallback opening uses the documented [Side Panel API user gestures](https://developer.chrome.com/docs/extensions/reference/api/sidePanel).

## 15. Exact Chrome checklist

1. Keep the existing server running, or start it from the project with `npm run server:start`. Open `chrome://extensions`, reload the existing Aristotle extension from this project's **dist** directory, then refresh existing website tabs.
2. On a generic HTTP/HTTPS page, check for one bottom-right ✦ launcher. Click it and verify Compact opens without the native side panel or a page-layout shift. Click the page outside the window, scroll the page, select page text and use a site control; they must remain usable.
3. Drag the launcher, then open and drag only the header. Inputs, text selection, action buttons and result scrolling must not drag the shell. Resize from the bottom-right handle and with its arrow keys. Try the viewport edges and smaller Chrome windows; the window must remain visible without page horizontal scrolling.
4. Expand and verify Current, Saved, Projects, Memory and relevant Shopping/Tracking views. Check AI settings, tooltips, dropdowns and account controls stay styled inside Aristotle. Choose a Project, minimize, reopen, hide with ×, then reopen via the toolbar; the Project and loaded result should remain. Compact returns to Current; Expanded restores full navigation.
5. Refresh the webpage and verify saved mode/geometry/launcher position restore. Resize Chrome, zoom in/out and open the browser sidebar; verify reclamping. Focus a page input and press Escape: Aristotle must not steal focus or react. Focus Aristotle and test Escape, keyboard navigation and visible focus.
6. On a captioned YouTube watch page, verify Current Source and Transcript ready, then run Understand once. Try every available visual mode, including Infographic; verify switching creates no new AI requests. Click a timestamp and verify seeking. Navigate Video A → B without a refresh; verify source/result state updates while shell mode/coordinates stay unchanged and only one root exists.
7. On Wikipedia or an article, verify extraction and Understand/Ask; click a real section reference. On X, verify visible source/thread intelligence and real post references. Exercise SPA navigation and ensure UI changes do not repeatedly trigger content refreshes.
8. On Amazon and Flipkart product pages, check source/variant facts and existing Compare/Alternatives/Track actions. Verify existing Save/Apply and Saved/Projects/Memory behavior from Expanded. Do not interact with carts/checkout as part of this check.
9. Open `chrome://extensions`, `chrome://settings`, `chrome://newtab` or a Chrome Web Store page and click the toolbar: no floating injection should occur; the side panel should remain usable. On a protected HTTP document where injection fails, check the badge/title and explicit fallback.
10. Test Alt+A, Alt+Shift+A and ↗. If shortcuts are not assigned, inspect `chrome://extensions/shortcuts`. The default toolbar should toggle floating Aristotle on supported pages.
11. With Aristotle visible on a website, reload the extension without refreshing that website. Within the next validity check, the old root should disappear and timers/observers stop without “Extension context invalidated” spam. Refresh the website and verify one new working root.
12. Check the extension error list and browser console, normal and reduced-motion settings, narrow sizes, and a site with strong global button/font styles. UI text must not appear in source extraction, and provider/Supabase session secrets must not appear in page DOM or logs.
