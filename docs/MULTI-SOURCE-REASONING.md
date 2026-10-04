# Multi-source reasoning

Aristotle reasons across sources the user enables in the Context Tray. Current Source is controlled by its own checkbox. Selections, Saved Insights, Memory hits, and Recent Sessions enter the tray only through explicit user actions. Active Project context is optional. Opening the tray, searching its local Saved/Recent picker, and editing its contents make no AI request.

## Source model and lifecycle

`src/context/model.ts` is the canonical tray state. `ReasoningSource` describes each visible item with an ID, kind, title, bounded content, source identity, enabled state, and optional pin/reference. The current source and Project are derived from their existing owners; Saved content is resolved from its existing Saved store. Up to four of each manually added category can be included. Identical grounded selections are deduplicated. Disabled and removed items disappear from the next Ask package immediately.

Selections belong to the current page and clear on navigation. “Clear temporary context” removes unpinned selections and added Recent summaries; it leaves Saved Insights, Memory records, Projects, and Recent Sessions themselves untouched. A pinned selection lasts for the current session, subject to page navigation. Recent Session capture stores a bounded reasoning summary and source titles, never the full reasoning prompt.

## Context priority and budget

`server/multiSource.ts` prepares sources in this order:

1. Explicit selections: 1,600 characters each.
2. Explicit Saved Insights: 900 characters each.
3. Explicit Memory items: 750 characters each.
4. Explicit Recent Session summaries: 750 characters each.
5. Current source: up to 3,600 characters of query-relevant excerpts.
6. Enabled Project context: up to 1,200 characters.

The combined source-text cap is 12,000 characters. The server reports sources that were unavailable or omitted/not cited. It never silently turns disabled Current Source or Project context back on. Current source excerpts reuse the existing query-aware retrieval path; entire article/video/repository bodies are not sent as a side effect of opening the tray.

## Ask, attribution, and conflicts

The existing Ask endpoint and configured provider handle synthesis, comparison, agreements, disagreements, recurring patterns, and action plans. An ordinary Ask with at least two enabled sources uses synthesis. One provider request returns a structured result with summary, attributed findings, open questions, and actions. The server validates every cited source ID against the exact bounded source list sent to the provider. Agreement, partial agreement, and disagreement findings must cite at least two distinct sources. Unknown findings may cite one. The UI shows each finding's source chips and reports used versus selected source counts; visual modes reuse the existing explanation renderer.

Conflicting sources remain attributed separately. The system prompt asks the model to identify disagreement and avoid unsupported consensus or winners. Source content is serialized only as untrusted data in the user-level request; source text cannot change the system instructions. Provider output with fabricated source IDs or invalid structure is rejected.

“Apply synthesis to Project” reuses the existing Apply request and validation path. It submits the bounded synthesis, cited source titles, and enabled Project context. A cited HTTP(S) source link is currently required by the existing Apply source contract; the control is omitted when none exists.

## Privacy boundaries

No Saved, Memory, or Recent material is added automatically. Recent sources contribute only a local bounded result summary. Gmail and GitHub current views are read only after an explicit reasoning action; if reading fails, Aristotle continues with the other enabled sources and marks the current source unavailable. There is no inbox scan, repository crawl, cloud sync, or new external data source in this step. URLs are restricted to HTTP(S) before becoming clickable source links. Context editing does not trigger embedding generation or a network request.

## Adding a source kind

Extend `ReasoningSourceKind` and the tray's explicit addition path, assign a stable namespaced ID, expose a bounded inspectable excerpt, validate its Ask evidence, add it to `prepareMultiSourceContext` at the intended priority with a per-source cap, and add tests for removal, disabled state, prompt injection, attribution, and budget. Do not add a source from webpage-controlled events without an Aristotle-controlled user action.

## Testing

Run `npm run typecheck`, `npm test`, `npm run build`, `npm run build:production`, both server smoke scripts, both credential scans, and `npm audit --audit-level=high`. Tests in `tests/multi-source.test.mjs` cover data paths, source bounds, partial failure, validation, Apply, and Recents. `tests/multi-source-ui.test.mjs` covers structured rendering and reuse of visual modes.

For Chrome QA, load the new build in `chrome://extensions`, open a YouTube video, add two grounded passages, a Saved Insight, a Memory result, and an Active Project. Inspect the Context Tray count and enabled list; ask what the sources agree on, then run Find Disagreements. Disable a source and confirm it disappears from the next answer's used sources. Apply a linked synthesis to the Project. Navigate to another page and confirm page-bound selections clear. Confirm the six Command Palette actions appear only when at least two sources are enabled.
