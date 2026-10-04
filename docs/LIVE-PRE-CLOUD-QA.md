# Aristotle Step 20J — live pre-cloud QA record

**Status: BLOCKED — browser-control URL verification unavailable**  
**Automated validation: PASS** (last completed in Step 20I; not rerun for this documentation-only closeout)  
**Live Chrome validation: NOT RUN**  
**Live scenarios completed: 0**

Computer Use identified one running Google Chrome window titled “Aristotle - Google Chrome,” but stopped before displaying or interacting with it because it could not safely verify the active URL. This happened repeatedly, including after the user opened and identified `https://example.com/` as the foreground public tab. The URL and loaded extension could not be independently observed. The only attempted live check was browser URL verification; no Aristotle interaction or public-site scenario executed. This is a **tooling block**, not a product failure. No Chrome bugs or P0/P1/P2 issues were confirmed, and no product code was changed for Step 20J.

| Area | Status | Environment | Bug severity | Notes |
| --- | --- | --- | --- | --- |
| Automated TypeScript and tests | PASS | Local Step 20I validation | None confirmed | TypeScript passed; 360/360 tests passed. |
| Development and production builds | PASS | Local Step 20I validation | None confirmed | Both builds completed. Production build used public placeholder values, not deployment credentials. |
| Server smoke tests | PASS | Local Step 20I validation | None confirmed | Development and production smoke tests passed. |
| Credential scans | PASS | Local Step 20I validation | None confirmed | Development and production extension outputs passed; no configured secrets or source maps found. |
| Dependency audit | PASS | Local Step 20I validation | None confirmed | `npm audit --audit-level=high`: 0 vulnerabilities. |
| Chrome setup and public-page check | BLOCKED | Running Chrome window; intended public tab `https://example.com/` | Not assessed | Computer Use could identify the window but could not verify the current URL before interaction. |
| Live Chrome product checks | NOT VERIFIED | Actual unpacked extension | Not assessed | No scenario reached an observable result. |

## Remaining live checklist

All items below come from [PRE-CLOUD-QA.md](PRE-CLOUD-QA.md). **NOT VERIFIED** means no live observation was made; it does not mean BUG or FAIL. Preserve that checklist for a human tester or a working browser-control environment.

### Floating workspace and basic navigation

- **NOT VERIFIED** — Load unpacked `dist`, reload it from `chrome://extensions`, refresh test tabs, click toolbar icon, and confirm one floating root/launcher, no side-panel interference, and no extension-context error spam.
- **NOT VERIFIED** — Open Compact/Expanded/Minimized/Hidden, restore, close, and reopen; check right anchor, drag, edge snapping, viewport clamping, saved position, and theme/glass/Project persistence without a fullscreen mode.
- **NOT VERIFIED** — Navigate by SPA and across tabs; confirm one root, current-source updates, and cleared stale transcript/analysis.
- **NOT VERIFIED** — Check 320, 360, 420, 500, and 560 px widths and browser viewport below 700 px: header, navigation, Project selector, composer, Current card, Context Tray, Command Palette, Recents, Projects, Memory, multi-source answers, and visualizations; no horizontal overflow.
- **NOT VERIFIED** — Keyboard-only Tab/Shift+Tab/Enter/Space/Escape, overlay focus return, visible focus, icon labels, and screen-reader names.

### Sources and actions

- **NOT VERIFIED** — Public article/Wikipedia: title/domain, readable extraction, Understand, Ask, section references, visual modes, Highlight, Save, Apply, Context, Recents, and empty/loading/error states.
- **NOT VERIFIED** — YouTube homepage, two captioned videos, and a video without captions: detection, metadata, transcript, Understand, Ask, Timeline, timestamp seeking, visual modes, Save, Apply, Context, Recents, Command Skills, and stale-state clearing.
- **NOT VERIFIED** — Public X page/status/thread: source detection, thread handling, Ask, Save, Apply, grounded references, source changes, and unsupported-page messaging where access permits.
- **NOT VERIFIED** — Gmail inbox and thread, only when the relevant account page is explicitly open and URL verification works: contextual Skills, Summarize, sender intent, actions, draft reply staying inside Aristotle, no email send, and no raw full-body persistence in Recents.
- **NOT VERIFIED** — Public GitHub repository, file, issue, and PR: contextual Skills, PR summary/risk/code/tests, action-triggered extraction, and no GitHub writes.
- **NOT VERIFIED** — Supported public product page: facts, price/spec extraction, analysis, comparison, alternatives, tracking, Ask, Save, Recents, Skill suggestions, long titles, and honest provider-unavailable states. Live comparison needs configuration if SerpApi is absent.
- **NOT VERIFIED** — `chrome://extensions` source-unavailable behavior while local Aristotle views remain usable.
- **NOT VERIFIED** — Select meaningful text at all four edges and across lines; verify Ask/Explain/Save/Apply/More, Simplify/Visualize/Add to Context, placement, copy behavior, input/editor exclusion, Escape/scroll dismissal, theme inheritance, and no AI request from selection alone.

### Knowledge and multi-source

- **NOT VERIFIED** — Context Tray for Current, multiple selections, Saved, Memory, Recents, and Project: type/title/excerpt, enable/inspect/remove, nearby text, add source, clear temporary context, long titles, bounded context, and zero AI requests while editing.
- **NOT VERIFIED** — Save insight, add to Context, Apply a cited result, restore a Recent Session, and observe short success feedback with no automatic Ask.
- **NOT VERIFIED** — Recents from YouTube/Gmail/GitHub/Product: deduplication, search, pin, restore, separate Open source, valid Project and visual-mode restore, bounded Ask history, delete/Clear all, empty state, and no effect on Saved/Projects/Memory.
- **NOT VERIFIED** — Command Palette by toolbar and Alt+Shift+P: instant open, local search, keyboard navigation, empty query, unmatched Ask fallback, Project/theme/glass submenus, Context/Skill commands, Recent search, and zero AI/network requests from searching.
- **NOT VERIFIED** — Multi-source reasoning with Current, two selections, Saved, Memory, and active Project: Synthesize/Agreements/Disagreements/Patterns, shared ideas, differences, evidence, questions, actions, citations, attribution, “Used N of M” coverage, disabled-source exclusion, and preserved conflicts.
- **NOT VERIFIED** — Apply from Current, Saved, Ask answer, and HTTP(S)-cited multi-source result; active Project default and source grounding. Internal-only synthesis must keep Apply unavailable without inventing a URL (documented release debt).
- **NOT VERIFIED** — Empty states for Saved, Projects, Memory, Recents, Context Tray, Ask history, product comparison, and price tracking.

### Appearance and accessibility

- **NOT VERIFIED** — Graphite, Violet Glass, Midnight Blue, Emerald, Rose Quartz, Amber, Frost, OLED, Aurora, and System at Low/Balanced/High glass on representative light and dark pages; contrast, menus, composer, references, and selection toolbar.
- **NOT VERIFIED** — Reduced motion, reduced transparency, and forced colors; visible focus/text/borders/controls and restrained drag/transitions.
- **NOT VERIFIED** — Long YouTube titles, email subjects, repository names, product titles, Project names, URLs, and Memory titles for wrapping/clamping.

### Services, errors, security, and performance

- **NOT VERIFIED** — Stop AI server after Ask/Understand: one offline status and Retry, local views still usable, no repeated errors or aggressive retries.
- **NOT VERIFIED** — Restart server, click Retry, and confirm recovery without extension reload; repeat with Settings/provider health.
- **NOT VERIFIED** — Memory not configured, configured but signed out, and offline states without local-data loss. Live Memory needs actual Supabase/backend/database configuration before it can PASS.
- **NOT VERIFIED** — Provider 429/invalid key/malformed response and product-provider failure: concise errors and sanitized diagnostics, no secrets/tokens/full context/Authorization headers.
- **NOT VERIFIED** — Chrome DevTools console/network: duplicate AI or extraction calls, repeated health calls, unhandled promises, extension-context errors, network loops, raw context/secret leakage; opening local panels must not trigger extraction/AI.
- **NOT VERIFIED** — Launcher and Compact speed, drag smoothness, Command/Context open speed, Recents loading, visual-mode switches, and source navigation CPU/network behavior.
- **NOT VERIFIED** — Production manifest, network targets, source maps, branding, CSP, no unintended development backend, and no server credentials in built output **as observed in live Chrome**. Automated artifact scans passed separately.

## Release disposition

Step 20J is closed as **TOOLING-BLOCKED**. Confirmed Chrome bugs: **none**; this is not evidence that there are zero bugs. P0/P1/P2 counts are **not assessed** because live testing did not run. Live QA remains required before private beta. Do not start cloud deployment or Chrome Web Store work based on this automated-validation result alone.
