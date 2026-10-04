# Selective glass polish — 2026-10-01

> This report describes the material design introduced before Step 20B. Its tokens now live in `src/workspace/tokens.css` and are reused by the floating shell and both shared-App surfaces. For current toolbar/window behavior, see [Step 20B](FLOATING-WORKSPACE-20B.md); the side-panel-only statements below are historical.

## 1. Design direction

Graphite, soft white and one restrained indigo accent. Reading surfaces dominate; translucent controls form a smaller material layer, following the requested approximate 80/20 direction rather than making every surface transparent. The native Chrome Side Panel remains the only application interface. No floating UI, window controls, launcher, selection toolbar or command palette was introduced.

Chrome's native panel is an extension document beside the webpage. Its backdrop filters affect only its own document, not neighbouring YouTube/article/store pixels. The shell has a 20px radius, quiet edge highlight and depth; the full viewport intentionally has no backdrop filter. This adapts the requested floating aesthetic to the current canonical interface.

## 2. Files changed

UI:

- `src/styles.css` — materials, palette, focus/fallback/responsive/scrollbar rules.
- `src/App.tsx` — semantic header/navigation/content/footer surface hooks only.
- `src/components/Header.tsx` — compact reflected header and bounded brand text.
- `src/components/Composer.tsx` — material/focus/send-button classes.
- `src/components/ProjectContextBar.tsx` — native-select soft pill and decorative active indicator.
- `src/components/AISettings.tsx` — model pills, strong settings popover and accessible trigger association.
- `src/components/ApplyProjectChooser.tsx` — strong contextual chooser surface.
- `src/components/Chat.tsx` — opaque answer/question surfaces and semantic reference pills.
- `src/components/InsightCard.tsx` — shared timestamp/section pill classes.

Validation/documentation:

- `tests/glass-ui.test.mjs` — eight additional regressions.
- `README.md`, this report and `docs/GLASS-POLISH-420.jpg`.
- Regenerated `dist`, `dist-production` and `server-dist`.

No AI calls, models, schemas, Project/Memory/Ask state logic, transcript extraction, storage, manifest entry points, backend architecture, dependencies or real environment files were changed. Existing handler bodies and native controls are retained. Temporary synthetic QA files, browser tabs and preview server were removed after testing.

## 3. Tokens

Existing `--at-*` tokens were extended, rather than replacing the token system:

| Role | Tokens / values |
| --- | --- |
| Solid reading palette | `--at-bg: #11131b`, `--at-surface: #1b1e28`, `--at-surface-raised: #252a37` |
| Text | `--at-text: #e9edf5`, `--at-muted: #afb8c9`, `--at-muted-subtle: #9ba6ba` |
| Three border levels | `--at-border`, `--at-border-interactive`, `--at-border-focus` |
| Material fills | `--glass-bg`, `--glass-bg-strong`, `--glass-bg-subtle`, `--glass-bg-hover`, `--glass-fallback`, `--glass-control-bg` |
| Edge reflection | `--glass-border`, `--glass-highlight` |
| Backdrop treatment | `--glass-blur: 22px`, `--glass-blur-soft: 10px`, `--glass-saturation: 125%` |
| Depth | `--shadow-card`, `--shadow-menu`, `--shadow-floating` |
| Accent | `--at-accent: #b4bdff`, `--accent-soft`, `--accent-hover`, `--accent-glow`, `--accent-ink` |
| Frame/scrollbars | `--at-radius-shell: 20px`, `--scrollbar-thumb`, `--scrollbar-hover` |

Repeated constants for the common brand/actions/composer/material controls were consolidated. Unrelated component styling and semantic warning/success colors were left intact.

## 4. Strong glass

AI settings and Apply chooser use `.glass-strong`: near-opaque graphite, 22px blur/125% saturation where supported, semantic border and bounded shadow. Reflections occupy only the top 32px and ignore pointer events. AI settings retains absolute positioning, stays inside narrow panel bounds, and gets a viewport-bounded scrolling height for long model lists.

The native frame/header borrow the stronger material appearance without applying a full-viewport filter.

## 5. Soft glass

Project/model selectors, AI trigger, action/suggestion controls, selected navigation and grounded reference pills use quiet translucent fills. These nested controls have **no individual blur**. Native select options use solid menu backgrounds. Tooltips remain opaque with a restrained menu border/shadow; they do not introduce another blur layer.

The composer uses its own bounded 10px treatment and restrained top reflection. Focus strengthens its indigo border/ring; the textarea does not create a duplicate inner outline.

## 6. Reading surfaces

Source cards, analysis, frameworks, infographic blocks, Saved cards, Memory results and specification/comparison content remain on solid surfaces. Ask answers and questions now explicitly use opaque semantic fills. Timeline content keeps its existing solid parent. No content is blurred or subjected to glass filters.

## 7. Accent

One indigo family marks primary actions, selected views, active Project dot, references and input focus. No bright brand gradient, neon outline, constant pulse, scale animation or moving reflection was added. Empty Project selection has a neutral dot and no active glow.

## 8. Dark mode

Dark graphite is primary. Soft-white headings and brighter neutral secondary text avoid thin, low-contrast text. Existing dark extension color-scheme behavior remains.

## 9. Light mode

The existing project has no light theme or theme switch. None was removed or added. A bright outside-preview background was tested while the panel retained its readable dark surfaces. This is not a new light-mode implementation.

## 10. Performance

Ordinary reading in all four tested widths has **one filtered element: the composer**. Opening a model menu adds its own bounded filter; nested chips/selectors remain unfiltered. There are no full-viewport filters, animated blur values, new polling loops or color-analysis logic. Transition properties are restricted to color, border and shadow.

The new CSS measured 44.55 kB / 9.08 kB gzip in the development build, compared with the prior 39.05 kB / 8.10 kB. No package was added. Filter-count/layout checks are evidence of bounded work, not a quantitative CPU/GPU benchmark; live device profiling remains manual if desired.

## 11. Accessibility

- Native buttons/selects/checkboxes, handlers, labels and keyboard behavior remain.
- AI settings trigger has a label and `aria-controls`; its existing expanded state remains.
- A Project dot is decorative (`aria-hidden`); selected name and control remain accessible.
- Composer and Project picker get clear focus rings; outer composer owns textarea focus indication.
- Placeholder and secondary text use readable semantic colors.
- Text token tests exceed 4.5:1 against solid/elevated/fallback/soft-control and bounded strong-glass fills. Focus/accent and send text contrast are also checked. These tests cover the new tokens, not a claim that every legacy text style was audited.
- Opaque defaults work without backdrop support. Reduced transparency removes filters and opaque-fills material surfaces. Existing reduced motion remains. Forced colors preserve borders and use the system highlight for focus.

## 12. Responsive behavior

Actual browser layout checks on a local synthetic fixture passed:

| Width | Synthetic source | Horizontal overflow | Composer accessible | Reading card |
| --- | --- | --- | --- | --- |
| 280px | YouTube | None | Yes | Opaque |
| 360px | Article | None | Yes | Opaque |
| 420px | X post | None | Yes | Opaque |
| 520px | Product | None | Yes | Opaque |

At 280px the expanded AI settings menu stays inside the viewport with no horizontal overflow; provider rows stack. A long Project name stays within its native selector. At narrow widths padding reduces instead of shrinking body text. Main content scrolls independently of the composer. Scrollbar styles apply only under `.app-shell`; content scripts load no stylesheet into websites.

## 13. Validation and preview

- TypeScript passed.
- **233/233 tests passed**, including all existing 225 tests plus eight material regressions. Existing tests were not weakened.
- Development and production builds passed. Production compilation uses command-scoped public CI placeholders; real `.env` was untouched and this is not a production deployment.
- Development and production server smoke tests passed.
- Both credential/build scans passed (9 files each).
- `npm audit --audit-level=low`: **0 vulnerabilities**.
- Local Chromium/in-app browser fixture checked real React components at the four widths, bright/dark external backgrounds, active/empty/long-name Project states, expanded AI menu, keyboard composer submit/focus, opaque Ask answer, real fixture timestamp callbacks, and one active Normal/Framework/Timeline/Infographic view. Mode switching left the fixture's single health request unchanged; no AI request was made.

The fixture used synthetic data and callbacks, not real YouTube/store content. Live Chrome extension/source acceptance is not claimed. Automatic approval rejected broad browser-state inspection because the current URL was unverified; verification was safely limited to the explicitly created local fixture.

![420px material preview with synthetic data](GLASS-POLISH-420.jpg)

## 14. Exact live Chrome checklist

1. Reload Aristotle in `chrome://extensions` from this project's **dist** folder, then refresh existing source tabs. No AI server restart is required for this visual-only change.
2. On a captioned YouTube video, click Aristotle's toolbar icon. Confirm only the native side panel opens, title/transcript state is correct, and the header/composer have restrained reflections. Run Understand using the existing server and check long text is opaque and readable.
3. Switch Normal → Framework → Timeline → Interactive Cards → Infographic as available. Check one active mode, existing references/seek behavior, no new mode-switch AI request and solid visual nodes. Scroll while the composer remains visible.
4. At approximately 280, 360, 420 and 500+px panel widths, check no horizontal scrollbar, legible source status, readable Project names, native selector focus and reachable composer. Type a question; verify one outer focus ring, Enter submits and Shift+Enter adds a line.
5. Check No Project and an active Project. The empty pill should be neutral; the active pill has a tiny accent dot/glow. Toggle the existing context option and check its behavior remains.
6. Open AI settings and Advanced task models. Check the popover is inside the panel, options are readable, and long lists can scroll without clipping. Verify native keyboard selection; do not change providers unless intended.
7. On Wikipedia/a normal article, X status/thread, Amazon and Flipkart product pages, check detection, Understand/Ask, references and existing shopping flows. Long summaries, answers, Saved/Memory items and specifications must remain opaque.
8. Repeat while a bright webpage and a dark webpage are beside the panel. The native panel should stay independent of webpage colors; no full page overlay/launcher should appear.
9. Check reduced motion/transparency and high-contrast settings where already enabled; no animation is needed to read or operate the UI. Do not change security/privacy settings as part of testing.
10. Close/reopen, switch active tabs and reload the extension. Check existing source/state behavior and no new extension errors. For optional CPU/GPU profiling, compare idle after animations settle; only bounded material areas should be filtered.
