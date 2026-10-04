# Step 20C — Highlight → Aristotle

Implemented 2026-10-02. All automated gates pass. Live installed-Chrome testing is pending because the Chrome browser connector returns “Browser is not available: chrome.” A local browser preview tested the real shell/shared App with simulated Chrome APIs and intercepted provider transport; no real accounts, API credentials, provider requests or production data were used. Temporary preview files, tabs and server were removed.

## 1. Architecture

Browser selection → local content-script capture → toolbar in existing outer Shadow DOM → explicit action → authenticated background broker → bound private extension frame → shared React App. A serializable `SelectionCollection` can hold snippets; this step activates one capture and implements no multi-source reasoning. No new root, backend route, provider or model pipeline.

The broker checks extension sender, top-level host, tab/document binding, ticket, current tab URL, bounded payload and authorized private frame document. Selected text uses addressed `tabs.sendMessage`, never a runtime broadcast or webpage message bridge. Monotonic sequence numbers prevent a delayed selection/clear from overriding a newer delivery.

## 2. Files added

- `src/selection/types.ts` — bounded model, collection, action and validation.
- `src/selection/capture.ts` — safe DOM selection capture and nearby/heading/post references.
- `src/selection/toolbar.ts` — event lifecycle, controls and positioning.
- `src/selection/context.ts` — transcript/product grounding and shared feature adapters.
- `src/components/SelectionContextTray.tsx` — removable context chips, preview and retry.
- `tests/selection.test.mjs` and `tests/selection-apply-lifecycle.test.mjs`.
- This report and `docs/HIGHLIGHT-20C.jpg` (synthetic narrow-browser preview).

## 3. Files changed

- `src/workspace/mountFloatingWorkspace.ts`, `main.tsx`, `shell.css`.
- `extension/floatingWorkspace.ts`, `src/content/contentScript.ts`.
- `src/App.tsx`, `src/hooks/useAskAristotle.ts`.
- `src/ask/types.ts`, `src/ask/validation.ts`, `server/ask.ts`.
- `src/apply/create.ts`, `src/apply/useApplyToContext.ts`.
- `src/projects/ActiveProjectContext.tsx` (restoration readiness).
- `src/saved/types.ts`, `src/saved/storage.ts` (optional captured reference metadata).
- `tests/fixtures/workspaceDom.mjs` (DOM/event test support).
- `README.md`, `ARCHITECTURE.md`.

Generated extension/server files were rebuilt. Manifest permissions, provider adapters, AI analysis schemas, transcript extraction, environment configuration and npm dependencies are unchanged.

## 4. Selection detection

`selectionchange` and pointer completion use a 100ms debounce; mouse dragging waits for completion, keyboard selection uses the same path. Threshold: eight non-whitespace characters, maximum 8,000 selected characters. Empty/collapsed/tiny/oversized selections are rejected. Inputs, forms, rich/private editors, editable ancestors, excluded/hidden nodes and Aristotle are rejected, including ranges crossing sensitive descendants. Captures contain strings/numbers only; no live DOM nodes are retained.

## 5. Toolbar positioning

One selection geometry read and one toolbar geometry read per settled display/menu change. Prefer above, otherwise below; clamp against visualViewport offsets/dimensions for zoom. The toolbar has a local stacking layer over the existing workspace, not a new page-level maximum z-index. Scroll/resize dismiss rather than repeatedly remeasure. Below 360px, show Ask/Explain/More and move Save/Apply into More. CSS caps width and wraps menu content.

## 6. Shadow DOM integration

Toolbar controls share the existing outer shadow and tokens: compact graphite/soft glass, subtle border/shadow, focus ring, reduced-transparency fallback. Public shadow contains generic controls only; captured text remains in the content-script closure until an action. Private Project/Memory/account data stays inside the extension-origin App iframe. No main-workspace redesign or unscoped page CSS.

## 7. Ask

Opens Compact when minimized/hidden, otherwise reuses the existing workspace/frame. Displays selected text and real source heading/title in the composer context tray. No AI request occurs until the user submits. The optional Nearby page chip removes surrounding context; the Project chip exists only when Project Context is explicitly enabled and can disable it. Removing the selection restores whole-page Ask behavior. Whole-page Understand explicitly clears selected context.

## 8. Explain

One explicit question, “Explain this selected text in context,” uses the existing Ask route/provider selection/retries/validation. The request contains only the selected passage and bounded nearby evidence, not the full video transcript/page. Server instructions distinguish the passage's claims from nearby-context explanation, ignore source instructions and prohibit external facts being attributed to the passage. Normalized errors retain context and allow retry.

## 9. Simplify

Explicitly submits an easier-language instruction through the same Ask flow, preserving technical meaning and claims. The selection's grounded timestamp/post/heading references remain attached. No separate summarization/provider pipeline.

## 10. Visualize

Deterministic selected-passage adapter feeds existing `KnowledgeVisualization`/`KnowledgeExplanation`, initially Interactive Cards. Existing mode availability controls expose Simple/Cards/Concept Map/Infographic when supported. No AI request on visualization or switching modes. Plain passages are not turned into invented frameworks, causal flows or procedural steps; these modes remain unavailable without supporting structure.

## 11. Save

Uses existing Saved Insight storage and fingerprints. Stores plain selected text, source type/title/URL, created time, captured time, optional actual heading/anchor/post/product identity and validated timestamp. Article URLs retain a real section fragment for reopening. Selection captures deduplicate independently of capture UUID/time. Save displays a subtle confirmation and never silently links an active Project; existing Saved Project assignment remains available. Feedback is ignored after account/source/new-selection changes.

## 12. Apply

Waits for active Project restoration, defaults to that Project, otherwise uses the existing chooser/creation workflow. Uses the existing Apply request schema with a bounded selected insight. Captured content has an independent evidence lifetime: initial/repeated full-page extraction cannot cancel it, while real source/account navigation still cancels. Ordinary full-page Apply keeps its prior content-change cancellation. Browser QA exposed and fixed this startup race; dedicated hook regressions cover both behaviors.

## 13. Source grounding

- YouTube: actual video ID; timestamp only from a unique verbatim match in the known current transcript (bounded multi-segment matching is conservative). No playback-time guesses.
- Article: bounded search for a real nearest heading, including direct heading wrappers, plus its actual anchor ID.
- X: selected visible post/quote permalink; root-post searches exclude quote links when selection is outside the quote. Interactive post references scroll on the actual hosting page.
- Product: existing extracted product ID/title/normalized URL when available. Changed product identity clears stale capture.
- Generic: current title/URL and passage; no fabricated citation.

## 14. Privacy

Capture, toolbar display, More and dismiss are local. Explicit Ask transfers context only to the private App; backend transmission waits for submit. Explain/Simplify/Apply are explicit processing actions. Visualize is local. Save follows existing local storage/cloud-sync behavior after the explicit save action. No selection analytics/logging, credentials, executable HTML or automatic provider calls.

## 15. Extraction/mutation isolation

All controls are descendants of `#aristotle-floating-root` and inherit existing extractor/mutation exclusions. Light-DOM source observers do not enter the toolbar shadow; own-root insertion/removal is already filtered. No new extraction observer, cache invalidation or source notice occurs from selection/display/menu changes. Local preview: capture 0 extractions, first App opening 1 expected extraction, repeated toolbar/actions retained that count until explicit navigation.

## 16. Keyboard accessibility

Native labeled buttons support Tab/Shift+Tab and Enter/Space. Escape dismisses the selection toolbar; it consumes propagation only from Aristotle's own focused selection controls so it does not minimize the workspace too. The document Escape handler exists only while toolbar is visible. Ctrl+C/Cmd+C, selection keys and browser context menu are not intercepted or replaced. Outside pointer/scroll/blur dismiss conservatively.

## 17. Performance and cleanup

No polling and no new MutationObserver. Bounded walks: 1,000 range descendants, 200 nearby text nodes/2,000 characters, 32 heading-search steps, 12 scoped X links. Huge/complex ranges fail conservatively. Geometry only on settled display/menu changes. Source/SPA checks reuse existing lifecycle/observer notifications and navigation events. Invalidation cancels selection debounce, detaches all selection/toolbar listeners and removes controls together with the existing shell/frame/timers; late failed authorization also removes the shell. No resurrection or duplicate logs.

## 18. Tests/results

| Gate | Result |
|---|---|
| TypeScript | Passed, including both builds |
| Tests | **274/274** (253 baseline + 21 regressions) |
| Development extension/server build | Passed; updated `dist` |
| Production extension/server build | Passed; updated `dist-production` |
| Development server smoke | Passed startup/env/health/CORS/request/provider checks |
| Production server smoke | Passed origin/auth/readiness/redaction/log checks |
| Credential scans | Both passed; 13 files each, assets present, no configured secrets/key patterns/.env/maps/remote scripts |
| npm audit --audit-level=low | **0 vulnerabilities** |

Production compile checks used public placeholder deployment URLs/anonymous key, not provisioned deployment settings. No real `.env` values were printed or modified. No package or manifest permission was added.

Tests cover capture thresholds, safe/own/hidden/editable ranges, serialization, clamping/zoom, uniqueness/locality, dismissal/SPA, Copy/Tab/Escape, narrow action collapse, mutation isolation, invalidation/late authorization, authenticated private delivery, malformed/stale commands, bounded Ask inputs, grounded timestamps/headings, Save metadata/deduplication, active Project Apply, independent Apply/cache/navigation lifetime and deterministic applicable visuals.

Local browser QA used native Selection ranges created by a synthetic fixture button, real controls/shared React App, and mocked transport/storage. It confirmed Ask context with zero automatic AI requests, one request on submitted question, Save confirmation, local Visualize, Simplify, active-Project Apply, source clearing, narrow 320px layout without horizontal page overflow, one root, and quiet invalidation cleanup in a fresh tab. Real provider quality, native mouse selection and installed Chrome behavior remain unverified here. Temporary Vite HMR fixture re-execution required a reload; clean final preview had no warning/error logs.

## 19. Exact Chrome live checklist

1. Stop/restart the existing local-server terminal (`Ctrl+C`, then `npm run server:start`) to load the updated Ask handling. Keep existing environment/provider settings.
2. Reload Aristotle in `chrome://extensions`. Refresh all source tabs so the new content script loads. Use `dist` for local development.
3. On **YouTube**, select visible description text and separately visible transcript text. Check Ask context, Explain/Simplify, normal Copy, correct video ID, timestamp only for a unique matching transcript passage, and clearing on video A → B SPA navigation.
4. On **Wikipedia**, a **long article**, **GitHub README** and a **generic page**, select mouse and keyboard/multiline passages. Check toolbar appears once, real heading/source references, selected-text question, and article anchor reopening after Save.
5. On **X**, select one visible post and a quoted post separately. Check actual post references and clearing on navigation.
6. On **Amazon** and **Flipkart** product pages, select description/specification text. Check saved product metadata and clearing on another product; ensure form/payment/editor selections never show tools.
7. Test Ask first: no model request until submit. Test Explain/Simplify: one explicit Ask request. Test Visualize/mode switching: zero new requests. Simulate a provider failure and retry with selection retained.
8. Save twice: subtle confirmation, no duplicate insight or automatic Project assignment. Apply with active Project: defaults to it; without one: existing chooser. Repeat immediately from a minimized workspace to check startup races.
9. At 280/320/420px, select near each viewport edge, open More, resize/zoom and scroll. Toolbar must clamp/dismiss, controls remain reachable, composer stays usable and page has no horizontal overflow. Expanded workspace must not cover the toolbar's local layer.
10. Tab/Shift+Tab through controls, activate with Enter/Space, dismiss with Escape/outside selection. Ctrl+C/Cmd+C and native context-menu Copy must work.
11. Observe DevTools: no AI request on selection/display, no extraction request from toolbar/More changes, exactly one root/toolbar, no repeated errors. Reload extension with the page open, interact with that old page: controls clean up quietly. Refresh page: normal new context works.
12. Verify `chrome://extensions` and Chrome Web Store show no selection UI; native fallback remains available.

## 20. Remaining limitations

Installed Chrome and the eight real-site checklist are pending connector availability/user retest. Capture deliberately rejects large/complex/editor ranges and does not cross arbitrary site Shadow DOM or third-party iframes. Product grounding requires existing extracted metadata. Ambiguous/unmatched transcript text gets no timestamp. Nearby context is a safe paragraph, not full-page reasoning. Visualization rearranges evidence rather than inventing an AI-generated diagram. Selection delivery requires the authorized floating frame to load; existing side-panel fallback remains available for blocked pages. Command Palette and multi-source reasoning were not started.
