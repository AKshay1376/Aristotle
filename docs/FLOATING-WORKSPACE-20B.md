# Step 20B — Floating Aristotle workspace

Implemented 2026-10-01. Development/production builds and automated validation pass. Live testing in the user's installed Chrome remains pending: the Chrome browser connector was unavailable. A temporary local browser fixture exercised the real shell and shared App with synthetic data; no accounts, credentials, real provider calls or production data were used. The fixture and its server were removed after testing.

## 1. Architecture

```text
supported webpage
  #aristotle-floating-root (one per top-level tab document)
    open Shadow DOM
      lightweight launcher / header / resize controls
      lazy chrome-extension://<own-id>/floating.html frame
        open Shadow DOM
          same React App used by index.html native fallback
          reserved workspace portal container
```

The public shell renders immediately, before preference reads, authorization, React dependencies, provider health, source extraction, Supabase or Memory. The heavy App starts only on first opening and remains mounted across minimize/hide/resize. Its current-page hook is bound to its hosting tab; the fallback retains active-tab following. AI pipeline, providers, schemas, transcript logic and backend code are unchanged.

## 2. Files added

- `floating.html`
- `extension/floatingWorkspace.ts`
- `extension/workspacePreferences.ts`
- `src/workspace/layout.ts`
- `src/workspace/protocol.ts`
- `src/workspace/mountFloatingWorkspace.ts`
- `src/workspace/shell.css`
- `src/workspace/tokens.css` (existing design tokens moved here)
- `src/workspace/main.tsx`
- `src/workspace/frame.css`
- `tests/workspace.test.mjs`
- `tests/fixtures/workspaceDom.mjs`
- This report and `docs/FLOATING-WORKSPACE-20B.jpg`

## 3. Files changed

| Area | Files |
| --- | --- |
| Browser integration | `extension/background.ts`, `extension/sidePanel.ts`, `extension/manifest.json`, `vite.config.ts` |
| Shared App and source binding | `src/App.tsx`, `src/hooks/useCurrentPage.ts` |
| Context guard and extraction isolation | `src/content/contentScript.ts`, `src/content/extensionContext.ts`, `src/content/uiIsolation.ts`, `src/content/extractPageContent.ts`, `src/content/extractProduct.ts`, `src/content/extractX.ts`, `src/browser/messageSender.ts` |
| Shared UI integration | `src/components/Header.tsx`, `AISettings.tsx`, `CloudAccount.tsx`, `FieldHelp.tsx`, `ProjectContextBar.tsx`, `src/styles.css` |
| Regression/security checks | `tests/content-context.test.mjs`, `side-panel.test.mjs`, `security.test.mjs`, `glass-ui.test.mjs`, `credential-scan.mjs` |
| Documentation | `README.md`, `ARCHITECTURE.md`, historical notes in `docs/SIDE-PANEL-FIX.md`, `FLOATING-WORKSPACE.md`, `GLASS-POLISH.md` |

Both `dist/` and `dist-production/` contain regenerated floating/native entries, manifest, content script, background worker, icon and required static chunks. `server-dist/` was rebuilt without server source changes. No package, API key, environment setting or cloud schema was added or changed.

## 4. Shadow DOM strategy and security

Both roots are **open**, as requested. Constructed stylesheets provide scoped packaged styles, including compiled Tailwind utilities in the private React frame. The host reset protects layout/font/pointer behavior from common website resets; its controlled layer uses `--aristotle-floating-layer: 1000000`. The root never paints or blurs a full-screen backdrop.

Open Shadow DOM is inspectable by the webpage and cannot protect private application state. Therefore only layout and generic shell controls are mounted directly on the page. Project data, Memory, auth UI and privileged React hooks remain in the extension-origin iframe, protected by the same-origin boundary.

Worker bootstrap checks the own extension ID, packaged frame URL, UUID ticket, source tab/document, frame ID/document and extension origin when provided. A cloned frame ID cannot reuse the binding. Reloading the same frame (AI settings) is supported; old frame documents cannot issue Ready/Minimize afterwards. Host preference messages allow only bounded layout fields. No `window.postMessage`, external messaging permission, provider key or arbitrary remote executable script is introduced. Existing trusted-context local-storage restriction, CSP, server CORS/auth and account-scoped data protections remain.

WAR exposure is generated from the floating entry's exact dependency graph. It uses explicit filenames, not wildcards, and does not expose background/content-script entries, index.html, source maps, configuration, server files or .env.

## 5. Display-state architecture

Layout has `mode: compact | expanded`, plus explicit `minimized` and `hidden` flags:

- **Minimized:** one 44 px launcher, private App retained if already opened.
- **Compact:** default 360 × 460 px; source, Project selector/context toggle, primary actions and anchored Ask composer. Secondary Project tools and navigation are available in Expanded. Creating a Project can still show the shared navigation so the user can return to Current.
- **Expanded:** default 430 × 700 px; current contextual features plus Saved/Projects/Memory and relevant Tracking. Both width and height can be resized.
- **Hidden:** neither launcher nor window is visible; toolbar/shortcut reopens it.

Switching window mode changes presentation props; it does not recreate the private React root or request an analysis. All nine visual modes use their existing validated representation and components.

## 6. Launcher

A semantic button shows ✦ with a descriptive accessible label. It defaults near the bottom-right, inherits shared glass tokens, supports pointer dragging and arrow-key movement, and has no pulse or ongoing animation. A completed drag suppresses the resulting click so it does not accidentally open.

## 7. Dragging

Pointer capture begins only on the title drag region or launcher. Header controls, form inputs, source content and scroll areas have no drag handlers. Primary pointer and left-button checks support mouse/trackpad pointer input. Movement passes a 4 px threshold; transforms are painted through at most one requestAnimationFrame. Pointer-up/cancel/lost capture end the gesture. The drag surfaces use touch-action:none and user-select:none without changing webpage body styles. Arrow keys move the focused drag region; Shift uses 30 px instead of 10 px.

## 8. Resizing

Expanded has a bottom-right handle supporting both dimensions through pointer capture or arrow keys. Useful minimum size is 320 × 360 px, maximum 720 × 960 px, always capped to the available viewport. Tiny viewports take precedence over minimum dimensions. Cancelled gestures restore their initial geometry.

## 9. Persistence

`extension/workspacePreferences.ts` stores only `aristotle_ui_workspace_v1` in Chrome local storage: x/y, width/height, launcher x/y, mode, minimized and hidden. It is device-local and account-independent; no Projects/cloud schema or knowledge sync is involved. Payload validation rejects extra fields, malformed modes, nonfinite/oversized coordinates and invalid dimensions.

Writes are debounced 150 ms and pointer gestures persist their final state. Late preference reads preserve user actions that happened before the read completed. A full webpage reload restores layout but can reset transient draft/chat/view state. Selecting Compact intentionally returns the shared view to Current; current-source visualization state remains mounted when expanding/compacting within Current.

## 10. Viewport clamping

Restore, drag, resize, open and viewport events clamp position and dimensions. Window resize/orientation and visualViewport resize/scroll cover zoom, browser sidebar, DevTools and viewport changes. The host clips overflow, remains pointer-transparent and does not add page horizontal scrolling. There is no ResizeObserver loop.

## 11. Toolbar behavior

`openPanelOnActionClick` is false. Supported-page toolbar clicks and `toggle-aristotle` message the top-frame host: hidden/minimized opens; open minimizes. Missing content-script receivers get one packaged contentScript.js injection and retry. Reinjection/SPA changes cannot create another root. Fresh suggested toggle shortcut: **Alt+Shift+Y**; existing Chrome assignments may remain unchanged.

## 12. Native fallback

The native `index.html` entry and Side Panel permission remain. **Alt+Shift+A** opens it directly within the keyboard gesture and hides the floating host on that tab. The window header's ↗ control minimizes floating and opens the fallback. Internal/protected/Web Store URLs route directly to it.

If asynchronous injection fails, the toolbar shows a ! badge and a fallback hint; the next click opens the fallback synchronously while this worker is active. The shortcut remains available even after worker suspension. Frame bootstrap/loading failures show a local fallback button. Opening floating closes the native fallback where [Chrome's close API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel#method-close) exists (141+). Older supported Chrome versions require closing an already-open debug panel manually.

## 13. Extraction isolation

`ARISTOTLE_EXCLUDED` includes both the new root and obsolete root ID. Generic/readable/article extraction excludes them; article detection/root selection and product/X DOM collections have focused exclusions. Light-DOM selectors/tree walkers do not traverse Shadow roots or iframe documents. Explicit ancestor/root checks also recognize nodes passed from Aristotle's shadow trees.

## 14. Mutation-observer isolation and navigation

Attribute/text changes inside Aristotle and root-only insertion/removal records are ignored. Source signature selection filters exclude Aristotle controls. Shadow/iframe updates cannot reach the page's light-DOM observer. Opening/typing/resizing therefore does not trigger a content notice or source rescan.

Actual page changes retain the existing bounded/debounced extraction cache and notices. The hosting-tab hook follows URL/title/reload/source notices and ignores other tabs. It does not remount the shell, frame or layout for SPA navigation.

## 15. Portal handling

Audit found no existing createPortal targeting document.body. Current menus, selectors, tooltips and choosers render inline under App and therefore stay inside the private Shadow root. A reserved `#workspace-portals` node is also inside that root for future portal consumers; future portals must target it rather than document.body. Native select popups retain native behavior.

## 16. Glass reuse

Existing GLASS-POLISH tokens moved intact into `src/workspace/tokens.css`, imported by the shared app and public shell. Launcher/header have bounded soft glass; composer/menu treatments remain shared. Knowledge remains opaque, with restrained borders and shadows. There is no full-page or full-window blur, nested heavy shell blur, glow animation or remote font requirement. Opaque, reduced-transparency, reduced-motion and forced-color fallbacks remain.

## 17. Accessibility

Controls are semantic buttons with names, visible focus rings and keyboard alternatives for movement/resizing. Opening does not automatically focus the frame or composer. Ask still explicitly focuses its input. Minimize/hide return focus to a previously focused page element when possible.

Escape closes AI/account menus, Apply chooser and focused tooltip first. Native selects consume Escape without minimizing. Otherwise Escape within Aristotle can minimize; no page shortcut is prevented when Aristotle is unfocused. Main content scrolls independently from the page, while header and Current composer stay outside the scrolling region.

## 18. Performance and invalidation

One public host, one lazily created React frame, one source observer; no UI polling, repeating context timer, ResizeObserver, fullscreen filter or ongoing animation. Only saves, source debounces and the one-shot frame timeout run as needed. Shared App/caches remain alive while minimized/hidden.

The context guard adds focused synchronous-operation and typed-request helpers. Invalid-context failures stay quiet; genuine runtime errors remain surfaced. Existing DOM checks plus passive focus/pageshow/visibility/input probes detect invalidation. Detection disconnects the observer, cancels pending source/save/load/animation callbacks, releases pointer capture, removes listeners/runtime handlers and removes the host/frame once. An idle tab with no activity can retain its old public shell until the next probe; it sends no repeating messages. A webpage reload loads the new extension context; old scripts are never resurrected.

## 19. Validation results

| Check | Result |
| --- | --- |
| TypeScript | Pass, no errors |
| All tests | **253/253**, zero failures (20 additional tests; previous 233 checks retained/adapted to the explicitly changed surface architecture) |
| Development build | Pass; current extension in dist |
| Production build | Pass; current extension in dist-production |
| Development server smoke | Pass: startup/env/health/CORS/input validation and Gemini health redaction |
| Production server smoke | Pass: injected env, PORT, origin/auth gates, health/readiness redaction and structured logs |
| Both credential/build scans | Pass: 14 generated files each including server bundle; no configured secrets, key patterns, .env, source maps or remote HTML scripts; manifest resources present |
| npm audit --audit-level=low | Pass, **0 vulnerabilities** |

Production compilation used public CI placeholders for backend and Supabase build configuration. It validates the production build path, not a provisioned deployment; configure real public endpoints before distributing production output. The real .env was untouched. No dependency was added.

Automated regressions exercise actual layout and host code, real content-script integration, uniqueness, immediate/lazy startup, modes, pointer/keyboard gestures, save validation, malformed preference recovery, viewport clamping, source/Shadow mutation isolation, SPA geometry preservation, host-bound source updates, runtime sender/iframe authorization, frame reload and clone rejection, menu/portal structure, toolbar retry/fallback, synchronous panel gestures, and complete invalidation cleanup. Original visual-mode/provider/schema/caching tests remain passing.

Local browser checks used the real host and shared React App with a synthetic Project/source and blocked provider network. Verified: outside webpage click succeeds; compact/expanded controls; same iframe/draft across resize and minimize; active Project; AI-menu Escape priority; source A→B updates without geometry change; composer anchored; widths approximately 320/360/420/500 with no App/main horizontal overflow; menu bounded at 320; 350 × 520 viewport clamp with no page overflow; zero generation requests during window/menu/typing changes. Pointer capture is covered by code tests; actual mouse/trackpad dragging and the seven live sites still need installed-Chrome testing.

![Synthetic local preview of the real shell and shared App](FLOATING-WORKSPACE-20B.jpg)

## 20. Exact installed-Chrome retest checklist

1. In chrome://extensions, reload Aristotle from this project's **dist** folder (or Load unpacked there if absent). Refresh all existing source tabs. Do not load dist-production's CI-placeholder build for actual server testing.
2. In chrome://extensions/shortcuts check **Toggle floating Aristotle** and **Open Aristotle side panel**. Chrome may retain an older assignment; choose Alt+Shift+Y and Alt+Shift+A if available.
3. Open each site below. Confirm one launcher and exactly one root; click toolbar to open/minimize, then launcher to reopen. Use × to hide, then toolbar to reopen. No native panel should open on a normal supported page.
4. Drag the title region and launcher with mouse/trackpad. Controls, typing and source scrolling must not drag the window. Expand; resize both dimensions. Check clamping at edges, after zoom/DevTools/sidebar changes, and at 320/360/420/500 px. Refresh to confirm local layout recovery.
5. Click/scroll the webpage outside Aristotle. Scroll a long Aristotle result without moving the page; the composer must remain visible in Current. Enter a draft, minimize/reopen and resize; draft should remain until a full source-page reload.
6. Select the existing active Project. Verify Use context, Apply, expanded Project tools and Saved/Projects/Memory still use existing account-scoped data. Sign-in should happen only in the private extension frame or native fallback.
7. With the existing server running, Understand one supported source once. Switch through Normal, Simple, Framework, Concept Map, Timeline, Comparison, Process, Interactive Cards and Infographic. Check one visualization at a time and zero extra provider generation calls. Test real timestamp/reference chips, Save and Apply.
8. Open AI settings, then press Escape: menu closes first and workspace stays open. A second Escape from a workspace input can minimize. Escape in an unfocused webpage must retain its normal behavior.
9. On chrome://extensions/settings/newtab and Chrome Web Store, toolbar should open fallback safely. On a supported page test the ↗ control/shortcut, then reopen floating; newer Chrome should close the fallback. No popup.
10. Reload the extension while keeping a source tab open. Return to/interact with it: old shell, listeners and pending work must disappear without repeated invalid-context errors. Refresh the webpage: a new valid launcher should appear. Do not expect the old script to resurrect.

| Site | Specific source/SPA check |
| --- | --- |
| YouTube | Homepage then a captioned watch page; video A→B via recommendation without full reload; correct video/title/transcript, grounded seeks, unchanged window position |
| Wikipedia / public blog | Readable article title and content; references scroll to real sections; no Aristotle text in extraction |
| X | Individual public post→another visible post; correct source and existing thread behavior; login-protected content remains unavailable gracefully |
| Amazon | Individual product, selected variant/price; normal Compare/Alternatives/Track behavior; product→product navigation preserves window |
| Flipkart | Individual product/variant; price and source correct; no interference with site controls |
| GitHub | Public repository/readme/documentation; correct source; normal page click/scroll/keyboard behavior |
| Generic webpage | Current source and Ask, no site or extension style leakage; primary actions remain usable |

For root count, the page DevTools expression `document.querySelectorAll('#aristotle-floating-root').length` should return 1 after valid injection (0 on protected pages). The public host's shadowRoot should be open. The webpage must be unable to read the iframe's contentDocument/private App DOM. To inspect React state, select the extension frame's DevTools context instead. No page API or message bridge should return Project/Memory/account data.

Highlight → Aristotle was not started; native fallback was retained.
