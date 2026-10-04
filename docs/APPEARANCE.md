# Aristotle appearance system

## Using it

Open **Settings → Appearance**. The theme dropdown and named swatches preview immediately; the selected swatch also has a check mark, border, heavier text and `aria-pressed`. Glass intensity defaults to Balanced, with Low and High options.

| Theme | Character |
| --- | --- |
| Graphite (default) | Neutral graphite, soft white text and restrained neutral accent |
| Violet Glass | Dark neutral reading surfaces, violet tinted chrome and soft violet focus |
| Midnight Blue | Navy chrome and restrained cool blue accents |
| Emerald | Graphite with muted emerald control accents |
| Rose Quartz | Neutral charcoal and muted rose glass |
| Amber | Warm graphite and restrained gold |
| Frost | Opaque light reading surfaces, graphite text and cool blue accent |
| OLED | Near black, opaque glass, no blur or reflections |
| Aurora | Neutral dark reading surfaces; violet/blue dual tone only in selected state, shell highlight, focused composer and logo |
| System | Graphite for dark device appearance; Frost for light |

Explicit themes ignore device color-scheme changes. Reduced transparency overrides opacity/blur/reflections without removing theme identity. Reduced motion disables color transitions. Forced-color mode retains system focus/border behavior. High glass keeps conservative alpha values (at least .94 dark / .96 light) so page backgrounds cannot compromise text readability.

## Architecture and boundaries

- `src/appearance/themes.ts`: one registry of ten IDs, palette definitions, semantic token derivation and strict preference validation. Spacing, typography and component structure remain shared.
- `src/appearance/preferenceStore.ts`: one Chrome local UI preference under `aristotle_ui_appearance_v1`, containing only `{ theme, glassIntensity }`. No sync storage, account scope, secrets or knowledge. Storage errors reach the Settings error message. Late startup reads and queued writes cannot reverse newer previews, including explicit Graphite selection before restoration finishes.
- `src/appearance/styles.ts`: one adopted stylesheet per Aristotle root, updated in place. Protected `:host` important custom properties prevent website declarations from overriding appearance. System/reduced-transparency listeners update tokens and are removed on disposal. Host invalidation destroys the appearance binding with the workspace.
- `src/appearance/connect.ts`: trusted native/private entry subscription outside the React tree. It updates tokens only; it cannot remount App, extract pages, issue generation requests or trigger cloud synchronization.
- `extension/appearance.ts`: trusted local storage changes distribute validated public IDs to supported top-level content-script hosts. Private frames and native panels receive Chrome local storage events directly. No Project, account, source text or credential is broadcast. Existing manifest permissions and private-frame authorization remain intact.
- `src/components/AppearanceSettings.tsx`: the Appearance section in the existing settings menu, which retains all provider controls. No extra header switcher or arbitrary CSS editor.

The outer workspace and selection toolbar share the same token sheet. The private App remains inside its extension-origin iframe; appearance does not move private data into the webpage's Shadow DOM. The native fallback uses the same palettes on its document root. Generic layout state continues using its existing separate validated UI key.

Reading surfaces remain opaque and neutral. Existing text/status utility colors now resolve semantic roles, so Frost works across summaries, Saved, Memory, Projects and controls. Remaining fixed form backgrounds and price-chart colors were converted to semantic tokens. Only bounded menus, shell controls, selection toolbar and composer use glass. Transitions cover background, border and text color for 140ms, never layout, blur or shadows.

## Files changed

New modules: `src/appearance/{themes,styles,preferenceStore,connect}.ts`, `src/components/AppearanceSettings.tsx`, `extension/appearance.ts`, `tests/appearance.test.mjs`, and this report.

Integration: `src/main.tsx`, `src/workspace/{main.tsx,protocol.ts,mountFloatingWorkspace.ts,tokens.css,shell.css,frame.css}`, `src/content/contentScript.ts`, `extension/{background.ts,floatingWorkspace.ts}`, `src/components/AISettings.tsx`, `src/styles.css`.

Semantic color migration only: `src/components/{CloudAccount,MemoryView,ProductAlternatives,ProductTracking,PriceHistoryChart}.tsx`.

Documentation/regressions: `README.md`, `ARCHITECTURE.md`, `tests/{glass-ui,workspace}.test.mjs`. No provider, server, schema, transcript, manifest, environment or npm dependency changes.

## Validation

| Check | Result |
| --- | --- |
| TypeScript | Passed (standalone check and both builds) |
| All tests | 294 / 294 passed, including 20 appearance tests |
| Development build | Passed; updated `dist` |
| Production build | Passed; updated `dist-production` with public deployment placeholders |
| Development server smoke | Passed |
| Production server smoke | Passed |
| Credential/build scan | Both passed; 13 generated files each, manifest assets verified |
| npm audit | Zero vulnerabilities |

- 20 new tests cover validation/fallback, local persistence/intensity, immediate preview, queued writes/restore races, private/native synchronization, token application, System behavior, reduced transparency, disposal, palette contrast, Aurora scope, selection inheritance, worker boundaries and real content-script integration.
- All ten themes and three intensities pass 4.5:1 primary/secondary text and button contrast checks, including glass over bright/dark backgrounds and hover states; focus passes 3:1 and status text passes 4.5:1 on reading surfaces.
- The browser preview used the real workspace mount, settings, theme bindings and shared App with synthetic source/Chrome APIs. All fetches were intercepted; no real providers/accounts were contacted. Violet switching preserved the typed draft and source state. The counters stayed at one initial extraction, zero AI requests and zero knowledge writes; initial mocked health/non-generation requests were unchanged.
- Frost/High persisted through a preview reload. At 320px, menu width and scroll width were both 266px, with no horizontal overflow. Midnight/Low selection toolbar inherited the same palette, 3px blur and white readable text. Malicious webpage `!important` custom properties did not override the outer theme.
- Preview source files/server/tabs were removed/stopped after validation. Proof images use synthetic data: [Violet](APPEARANCE-VIOLET.jpg), [Frost at 320px](APPEARANCE-FROST.jpg), [selection toolbar](APPEARANCE-TOOLBAR.jpg).

Installed Chrome integration remains a manual retest; the browser connector available here is the in-app browser. Production build verification uses public placeholder deployment URLs and does not change the real `.env`.

## Exact Chrome retest

1. Open `chrome://extensions`, reload Aristotle from this project's updated `dist`, and refresh existing source tabs to attach the new content script. This initial software reload is required once; changing themes afterward needs no reload.
2. Open Aristotle on an article or YouTube watch page. Type an unsent question and open **Settings → Appearance**.
3. Try Graphite, Violet Glass, Midnight Blue, Frost and OLED. Confirm the workspace chrome, private App and selection toolbar colors match. The unsent question and existing analysis should remain intact; no new provider or extraction work should start.
4. Try Low, Balanced and High. Long summaries/answers remain opaque and readable. Select website text to inspect the toolbar; test near 320px and 420px widths without horizontal scrolling.
5. Close/reopen Aristotle, switch tabs, navigate within YouTube and restart Chrome. The chosen theme and intensity should remain.
6. Choose System and change device light/dark appearance. System should follow; explicit Violet or another chosen theme should stay fixed.
7. Enable reduced transparency/motion where available. Glass becomes opaque with no reflections/blur and transitions stop; accent/focus identity remains. Check the native fallback with **Alt+Shift+A**.
