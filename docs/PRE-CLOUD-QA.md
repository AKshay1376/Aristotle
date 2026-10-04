# Aristotle pre-cloud QA

This is a **manual test checklist**, not a record of completed Chrome testing. Use the production build from `dist-production` for release checks and the development build from `dist` for the local AI-server checks. Test with a fresh Chrome profile as well as an existing profile with saved preferences. Record browser version, extension ID, server mode, and any failed step.

## Floating workspace and basic navigation

- [ ] Load the unpacked extension, click its toolbar icon, and confirm exactly one floating Aristotle root appears without opening the side panel.
- [ ] Open compact, expand, minimize, restore, close, and reopen. Check the right-side anchor, edge snapping, viewport clamping, saved position, and persisted theme/glass/active Project.
- [ ] Navigate a site without a full page refresh, then move between tabs. Confirm one launcher/root and current-source changes; no stale transcript or analysis appears.
- [ ] At widths 320, 360, 420, 500, and 560 px, plus a browser viewport below 700 px, inspect the header, all five navigation destinations, composer, Current card, Context Tray, Command Palette, Recents, Projects, Memory, and active visualizations. Confirm no horizontal scroll or inaccessible control.
- [ ] Use keyboard only: tab through controls, open Settings/Context/Command, operate arrow keys and Enter in Command, and close overlays with Escape. Confirm visible focus, useful screen-reader labels, and focus return.

## Source and action flows

- [ ] On a normal article, verify title/domain, readable content, Understand, Ask, Save, Apply, source references, and empty/loading/error states.
- [ ] On YouTube home and two captioned watch videos, verify page type, video metadata, transcript state, timestamps/seek, analysis, and switching videos without stale results. Check a video without captions gracefully.
- [ ] On X and an X post, verify the correct source card, available extraction/analysis, grounded post references, and unsupported-page messaging.
- [ ] On Gmail thread and GitHub issue/PR pages, verify contextual Skill suggestions and that content extraction happens only after an explicit action. Check a normal GitHub repository and Gmail inbox too.
- [ ] On a product page, inspect product facts, comparison, alternatives, tracking, empty/loading/unavailable states, and long titles. Confirm no provider outage is presented as a false comparison.
- [ ] On `chrome://extensions`, verify the source is unavailable and Aristotle remains usable for local views.
- [ ] Select text near all four page edges and across multiple lines. Check the lightweight Ask/Explain/Save/Apply toolbar, More menu, placement, and Add to Context.

## Knowledge and multi-source

- [ ] In Context Tray, inspect type, title, excerpt, enable state, removal, and nearby text for Current, selection, Saved, Memory, Recent, and Project sources. Test a long title and several sources; confirm bounded context.
- [ ] Save an insight, add it to Context, apply a supported cited result, and restore a Recent Session. Confirm short feedback and no automatic Ask on restore.
- [ ] In Recents, test search, pin, restore, Open source, delete, Clear all, and empty state. Check that Recents reads as working history while Saved remains intentional knowledge.
- [ ] Open Command Palette with keyboard and toolbar. Test empty query, unmatched Ask fallback, project/theme/glass submenus, Recent search, and multi-source commands. Search must stay local.
- [ ] Ask with at least two enabled sources. Inspect Shared ideas, Differences, Evidence, Open questions, Actions, citation links, and “Used N of M sources” coverage. Disable/remove a source and verify it is excluded from the next request.
- [ ] Verify an internal-only multi-source synthesis does **not** offer Apply. The current Apply schema requires an HTTP(S) source URL; do not fabricate one.
- [ ] Check Saved, Projects, Memory, Recents, Context Tray, Ask history, product comparison, and price tracking when empty.

## Appearance and accessibility

- [ ] Inspect Graphite, Violet Glass, Midnight Blue, Emerald, Rose Quartz, Amber, Frost, OLED, Aurora, and System at Low/Balanced/High glass. Check text contrast, controls, overlays, and legibility over light and dark host pages.
- [ ] Enable reduced motion and reduced transparency/forced colors in the OS/browser. Confirm focus, text, borders, and controls remain visible; drag and transitions stay restrained.
- [ ] Test long YouTube titles, email subjects, repository names, product titles, Project names, URLs, and Memory titles for wrapping/clamping without layout breakage.

## Services, errors, and security

- [ ] Start the local AI server, complete one Ask/Understand, then stop it. Confirm one **AI server offline** status, local Saved/Projects/Recents remain usable, and no automatic retry loop or repeated error spam.
- [ ] Restart the server, click Retry once, and confirm the status recovers without reinstalling/reloading Aristotle. Repeat with Settings open and check provider health.
- [ ] With Supabase unset, verify Memory says **not configured**. With cloud configured but signed out, verify sign-in guidance. With network unavailable, verify offline guidance without losing local data.
- [ ] Simulate provider 429/invalid key/malformed response and product-provider failure. Confirm short user-facing errors and sanitized development diagnostics; no key, token, complete context, or Authorization header in logs.
- [ ] Inspect `dist-production` manifest, network targets, source maps, branding, and CSP. Confirm no local-development backend is silently used by cloud tasks and no server credential appears in built files.

## Release gate and known debt

Run `npm run typecheck`, `npm test`, `npm run build`, `npm run build:production` with explicit public deployment placeholders, both server smoke scripts, both credential scans, and `npm audit --audit-level=high`. Keep the resulting reports with the release record.

**Apply internal references:** Apply validation, storage, and cloud sync currently require an HTTP(S) source URL. Supporting internal Saved/Memory/Project/Recent references needs a versioned persistent source identity and corresponding server/client validators and migrations. Until then, internal-only synthesis cannot be Applied; cited external-source results still can.

**Cloud deployment blockers:** Configure production backend URL, public Supabase URL/anon key, server-side provider credentials, authenticated API and CORS origins, database migrations/policies, and deployment smoke tests. Perform this checklist in live Chrome before publishing. No cloud deployment is implied by a successful local build.
