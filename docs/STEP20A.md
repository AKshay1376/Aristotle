# Step 20A — Active Project context and knowledge explanations

## Files added

- `src/projects/activeProject.ts` — scoped ID persistence and Project resolution.
- `src/projects/ActiveProjectContext.tsx` — derived shared context, storage subscription, account/deletion handling.
- `src/ask/projectContext.ts` — bounded Ask context contract and Project Memory filtering.
- `src/knowledge/types.ts`, `validation.ts`, `adapters.ts` — native visual schema, validation, deterministic adapters.
- `src/components/ProjectContextBar.tsx`, `FieldHelp.tsx`, `KnowledgeExplanation.tsx` — compact controls, accessible help, visual renderer.
- `tests/project-explanations.test.mjs` — Project/context/provenance/visual regression tests.
- `docs/STEP20A.md` — this implementation report and Chrome checklist.

## Files changed

- `src/App.tsx` — shared context, Project bar, explicit Ask opt-in, Apply default, visualization wiring.
- `src/ask/types.ts`, `validation.ts`, `conversation.ts`, `src/hooks/useAskAristotle.ts`, `server/ask.ts` — optional Project context, source-only Understand requests, bounded validation, safe prompt integration.
- `src/apply/retrieval.ts`, `useApplyToContext.ts` — shared relevant-knowledge selection and reuse of an identical completed Apply request.
- `src/components/VideoAnalysis.tsx`, `ArticleAnalysis.tsx`, `XAnalysis.tsx`, `ProductAnalysis.tsx`, `ProductComparison.tsx`, `AppliedContextView.tsx`, `Chat.tsx`, `SavedInsightCard.tsx`, `MemoryView.tsx` — source-specific visual adapters and existing Normal content/actions.
- `src/components/ProjectForm.tsx`, `ProductTracking.tsx`, `src/styles.css` — contextual help and scoped responsive visual styles.
- `README.md` — usage link/instructions.
- Generated `dist`, `dist-production`, and `server-dist` files are rebuilt.

## Active Project architecture and persistence

`useActiveProjectContext` resolves the selected ID against the existing `useProjects` array. Project objects are not duplicated in a new store. It exposes the Project, ID, goals/context, linked insight count, relevant Saved knowledge, and Memory availability through one React context.

Chrome local storage saves only the ID under `atreus_active_project_v1`, with the existing account suffix convention. Guest selection is separate from each signed-in account. Captured account revisions reject stale reads and queued writes, including A → B → A transitions. Deleted Projects resolve to No Project and clear the remembered ID only after Projects finish loading. Failed restoration leaves a usable selector and an error message. The Ask checkbox is deliberately not persisted; it requires a fresh explicit opt-in and resets on a Project/account change.

## Ask and Apply integration

With **Use Project Context** checked, Ask sends current source evidence plus the Project name/type/description/goals/context, up to four relevant linked Saved snippets, and up to four matching Project-scoped Memory snippets. Saved retrieval considers the question and source title. Memory is searched only for the explicit question when signed-in Memory is ready. Failed Memory retrieval allows Ask to continue with Project/Saved context; the answer labels whether Memory was included, found no matches, or was unavailable. Requests and conversations reset when their source or selected context changes. Project notes are untrusted input, not instructions or independent evidence about the current source.

Understand remains source-only, including the generic webpage path that uses Ask internally. Source-only Understand does not include Project data or Project conversation history. Normal video/article/X/product analysis stays unchanged.

Apply defaults to the active Project. **Choose another for Apply** opens the existing chooser. **Visualize for Project** explicitly invokes the existing grounded Apply pipeline and opens its infographic composition. Identical completed Apply requests are reused in the current source/account session; changes to the request, source content, or account invalidate reuse. Switching visual formats never requests Apply again.

Saved cards show membership in the active Project and expose Add/Remove actions without replacing their existing multi-Project chooser. Memory defaults to **All memory** and offers **This Project** plus other existing Projects. Switching account/filter aborts and clears old results. Deletion returns the filter safely to All memory.

## Visualization architecture, modes, and AI usage

`KnowledgeVisualization` contains bounded nodes, labelled membership edges, references, ordered step IDs, comparison columns/rows, title, and summary. Validation rejects invalid IDs, missing edge endpoints, forged references against the supplied source registry, unsupported reference kinds, malformed rows, duplicate IDs, negative/nonfinite timestamps, and oversized output. Limits: 16 nodes, 20 edges, 24 references, 12 steps/rows, four comparison columns, and 40,000 serialized characters. Existing complete Normal results remain available when a visual view shows selected insights.

| Mode | Available when | Behavior |
| --- | --- | --- |
| Normal | Always | Existing prose and actions. |
| Simple | A summary exists | Compact first-sentence excerpt and up to three idea labels; no AI paraphrasing. |
| Framework | Analysis contains frameworks or validated Project applications | Dedicated framework blocks; explicit arrow chains render a vertical stated sequence. |
| Concept Map | Grounded concepts exist | Small SVG plus HTML concepts under the source/analysis; membership relationships only, not invented causal edges. |
| Timeline | Verified video references exist | Ordered original timestamp pills with the existing seek behavior. |
| Comparison | At least two observed listings and attributes exist | Actual attributes, confidence, currency, and Unknown for absent values. |
| Process | Explicit consecutive Step 1/2/etc. labels or a visible X thread exists | Stated steps or visible author-post order; partial threads remain labelled. Unordered action lists are not assigned an invented sequence. |
| Interactive Cards | Insights exist | Keyboard-native expandable takeaways, explanation, provenance, and existing Save/Apply where a current source supports those actions. |
| Infographic | Insights exist | Dedicated stacked composition: source title, two-line TL;DR, numbered idea blocks, stated framework flow, timestamped highlights and compact actions. Empty groups are omitted. |

YouTube, article, X, product, product comparison, Ask, Apply, Saved, and Memory answers use reusable local adapters. No transformation in this step requires an AI call. Analysis/Ask/Apply themselves continue using their existing AI pipelines. No image generation, graph library, backend visualization endpoint, export, or new package was added.

## Grounding and saving

- Video references snap to existing transcript segment starts within six seconds; unsupported timestamps do not create Timeline pills.
- Article references require an exact unique extracted heading. Clickable anchors use existing article navigation.
- X references require an extracted post ID. Visible thread order is distinct from procedural ordering.
- Product facts require matching extracted specifications; listing comparison values come directly from existing listing records. Possible-match confidence and unknown variants remain visible.
- Ask references have already been grounded by the server. Memory citations point to actual saved evidence, without invented timestamps.
- Saved manual notes retain a Saved-source label rather than being mislabelled as validated AI analysis.
- Concept-map lines represent source membership; framework relationships are shown only as stated in existing explanations.
- Save stores title, explanation, source reference and any grounded timestamp through existing Saved storage. Frameworks/comparisons are stored as searchable text, never SVG markup or screenshots. Existing sync/indexing makes them available to Memory. Memory answers save their content and evidence links when a real source URL exists; Project-only Memory without a source URL does not invent one.

## Input help, responsiveness, and accessibility

Reusable `FieldHelp` adds a compact info button/tooltip for Project Goals, Project Context, target price/drop, Memory search, and the Ask context toggle. Help appears on focus/hover and has accessible descriptions; Escape moves focus off the help button. Input labels still point explicitly to their text areas/number field.

The main existing scroll area and fixed composer remain intact. Visual containers wrap long text. At container widths of 320px or less (including a 280px panel), comparison rows become stacked labelled values, graphs become one column, and decorative SVG connectors hide. Expandable cards limit vertical clutter. Native selects, buttons, summaries/details, visible global focus outlines, semantic table roles, text labels, and existing reduced-motion rules preserve keyboard access. SVG connectors are decorative; the complete meaning remains in HTML source/concept labels and explanations without color.

## Validation

Verified on 2026-10-01 after the rendering fix: TypeScript passed; **220/220 tests passed**, including **38 Step 20A tests**; development and production builds passed; development/Gemini and production server smoke tests passed; credential/MV3 asset scans passed for both extension outputs (nine files each); `npm audit --audit-level=low` reported **zero vulnerabilities**. The production compile used public placeholder configuration. Live Chrome/account/provider integration remains the manual checklist below.

Run from the project directory with the supported Node runtime:

```powershell
npm run typecheck
npm test
npm run build
npm run build:production
npm run server:smoke
npm run server:smoke:production
npm run security:scan
npm run security:scan:production
npm audit --audit-level=low
```

Production compilation requires the existing public backend/Supabase configuration. Validation can use public placeholder URLs/anon configuration in the command environment; this is a compile check, not a deployed production setup. No real `.env` credentials are printed or changed for this step.

New automated coverage includes Project selection/restoration/deletion fallback, guest/account isolation and delayed-operation rejection; explicit Ask context, source-only Understand, Apply default/alternate choice; frameworks, original timestamps, article headings, X order, product facts, missing comparison values, process applicability, cards, schema rejection, source-change reset, bounded long identities, deterministic no-network conversion, Memory/Apply provenance, accessibility markup, and narrow-container CSS.

## Exact Chrome testing checklist

1. Restart the existing local AI server with `npm run server:start`. In `chrome://extensions`, reload Aristotle's unpacked **dist** extension, then reload existing source tabs so new content scripts are installed. Open the sidebar using the toolbar icon.
2. Create two Projects with different goals/context. Return to Current. Select the first in Project Context; verify its name and linked insight count. Choose No Project; verify the optional context controls disappear.
3. Select the first Project again, close/reopen the sidebar, and verify selection restores. Delete that Project in Projects; verify Current falls back to No Project. Reopening must not restore the deleted ID.
4. Select a guest Project, then sign in to account A/B using existing Cloud setup. Each account must see its own Project list/selection; signing out restores guest selection. Do not expect another account's Project ID, notes, answers, or Memory results.
5. On a captioned YouTube video, run Understand with Project context unchecked. Enable Use Project Context and ask a question about the Project goal; verify the answer's Project label and Memory availability note. Disable the checkbox and ask a source question; verify no Project label. With the checkbox enabled, Understand must still produce a source summary. Repeat on a generic webpage.
6. Start an Ask request, change Project/toggle/source/account, and verify its old answer never appears in the new context. Navigate Video A → B without refreshing; source results/Timeline references must follow B.
7. Apply with an active Project; verify no redundant chooser and the result names that Project. Use Choose another for Apply; choose the second Project and verify the result names it. Use Visualize for Project; verify the active Project's existing Apply result opens as an infographic. Repeating an identical completed Apply must reuse the result.
8. From Saved, add/remove an insight to/from the active Project. Verify its membership and count update while membership in the other Project remains intact.
9. With working signed-in Memory, search All memory, then This Project, then All memory again. Verify current Project scoping and clearing old results. Delete/change the active Project during search; verify no stale result. Inspect a Memory answer's Cards/Infographic and real Saved-source links.
10. On an analyzed video, switch Normal → Framework → Cards → Timeline → Concept Map → Infographic. Verify no new AI network request occurs for format switches. Open a card, inspect its explanation/reference, Save it, and Apply it. Click a Timeline pill and verify the current video seeks to its original timestamp.
11. On an article, inspect Argument/Concept/Cards views and click an extracted section reference. On an X thread, inspect visible-post Process order, partial labels, and clickable post references. An unrelated/missing heading or post must not become a fake link.
12. On a product, inspect strengths/tradeoffs and exact product facts. Run Compare, switch to Comparison, verify actual listing values, explicit confidence and Unknown values. Open a listing, save the comparison, and confirm its text is searchable in Saved/Memory after sync.
13. Use content with an explicit numbered procedure to verify Process. Ordinary unordered action items must not offer Process solely because they are an array. Framework chains only show relationships already stated in the analysis.
14. Save a framework; inspect Saved and Memory search after sync. Confirm text knowledge/provenance is stored, not a picture or SVG. Global Saved/Memory behavior must remain accessible.
15. Resize the Chrome sidebar to approximately 280px. Check Project selection, all available modes, stacked Comparison, single-column Map, wrapping labels and collapsible cards. The composer must remain accessible while results scroll.
16. Tab through the selector, checkbox, help buttons, mode selector, card summaries, source pills, Save and Apply. Use Enter/Space to operate them. Inspect visible focus and help text, then enable reduced motion and verify no required animation or color-only explanation.

These browser/account/provider checks are the manual integration checklist; automated fixtures and smoke tests do not claim to exercise a live signed-in Chrome/Supabase/AI session.

## Visual rendering bug fix

The previous Infographic branch rendered a group heading and then reused the expandable card helper. Every card's summary repeated its group label, so “Key ideas” appeared as both a section heading and a card category. Native `details/summary` markup added the disclosure triangle. Sharing these paragraph-heavy expandable cards across visual modes also made Infographic resemble Normal. The original valid-mode conditional already excluded Normal children; the defect was the visual composition, not an extra Normal branch.

Changed files for this fix:

- `src/components/KnowledgeInfographic.tsx` — focused native HTML infographic; one heading per canonical group, numbered ideas, compact excerpts, explicit vertical framework chains, real references, compact actions and one provenance label.
- `src/components/KnowledgeModeView.tsx` — explicit switch returning one of nine dedicated presentations. Only Normal receives prose children; only Interactive Cards uses disclosure markup.
- `src/components/KnowledgeExplanation.tsx` — common selector, grounded reference handlers and existing Save/Apply behavior delegate to the selected renderer.
- `src/styles.css` — bounded single-column infographic layout and compact non-expandable visual blocks. No CSS rule hides a malformed disclosure marker.
- `tests/project-explanations.test.mjs` — seven new regression tests plus the updated Concept Map assertion. Normal mounting, heading uniqueness, disclosure removal, all nine routes, grounded references, empty sections and narrow layout are covered; existing no-network conversion test remains.
- `docs/STEP20A.md` and `docs/STEP20A-infographic-420.png` — updated report and browser fixture evidence. Generated extension/server build outputs were rebuilt.

The browser fixture used the real components and a validated visualization with every mode available. Changing the native selector through all nine modes showed exactly one active region each time, Normal text only in Normal, and zero fetch calls. Clicking 0:07 invoked the reference callback with the original caption start of 7 seconds. At outer widths 280/420px, client and scroll widths were equal (278/418px, excluding the border). Infographic contained zero `details` or `summary` elements. The temporary fixture and Vite process were removed after checking. The screenshot uses synthetic test content, not a live provider response.

No analysis schemas, adapters, provider code, transcript extraction, backend architecture or environment configuration changed. Switching modes uses already validated data without AI requests.

### Chrome retest for this fix

1. In `chrome://extensions`, reload Aristotle from this project's development **dist** directory. Refresh the open YouTube page and reopen the sidebar.
2. Run Understand once (or reuse a completed session result). Choose **Explain as → Infographic**. Expect the title, compact TL;DR, one KEY IDEAS heading, stacked numbered blocks, framework flow where stated, highlights and action blocks where present. No Normal prose or disclosure triangles should appear inside Infographic.
3. Switch through every available mode and back to Infographic. Only the selected presentation should appear; the AI server should receive no new analysis/Ask/Apply request from those switches. Comparison and Process appear only when the existing data supports them.
4. Click a timestamp chip and verify the current video seeks correctly. Resize the sidebar to roughly 280px and 420px; verify no horizontal scrolling, readable blocks, vertical result scrolling and an accessible composer. Test an article heading, X post and product fact reference on their respective source views; missing sections must stay absent.
