# Performance audit (Step 17)

This is a development checklist, not a claim of browser timing measurements. The baseline was recorded from the existing production build before the Step 17 changes. Sizes are uncompressed file sizes.

| Build output | Before | After |
| --- | ---: | ---: |
| `dist/background.js` | 3,261 B | 3,261 B |
| `dist/contentScript.js` | 25,062 B | 25,653 B |
| `dist/assets/client-SyxuOUcP.js` (Supabase client chunk) | 228,545 B | 228,545 B |
| `dist/assets/panel-*.js` | 447,119 B | 447,782 B |
| `dist/assets/panel-*.css` | 32,455 B | 32,479 B |
| `server-dist/index.js` | 995,806 B | 995,806 B |

The Supabase client is the largest separately emitted extension dependency. No dependency was replaced solely to reduce bundle size. The Step 17 changes target repeated work at runtime; they add a small amount of bundle code.

## Changes and findings

- The content script previously computed a full source signature after frequent mutations in excluded page chrome, including YouTube player controls. It now ignores those mutations for change notifications, while still checking URL changes and meaningful content mutations. The existing 900 ms debounce and 4 s maximum wait remain.
- Two extraction requests for the same unchanged document could parse the DOM twice, for example after a content-ready notice and a tab-complete event. A one-entry content-script cache reuses the structured result for the same URL and title until a meaningful mutation or change event. It never persists page text.
- Cloud auth restoration and auth-state notification could schedule the same sync twice. The same signed-in user is handled once. Local saved/project changes and reconnects still schedule a sync.
- Cloud sync previously performed repeated linear searches across projects and project relations during reconciliation. Lookup maps now reuse those records within one sync.
- A completed cloud sync used to request a Memory index pass even when no relevant local data changed. A pending-change flag now requests indexing after sign-in and relevant saved/project/applied/deletion changes. The server still checks content hashes before embedding.
- Cloud sync and Memory index completions now honor component lifetime and signed-in user changes. Timers and subscriptions are removed at unmount. An offline index attempt leaves its pending-change flag intact.
- Existing transcript loading, analysis, comparison, recommendations, Ask, tracking and long-video work already has source guards, caches, request throttles or aborts appropriate to its semantics. No request-count reduction was made in those paths without evidence that it would preserve coverage and source identity.

## Cache inventory

| Data | Key / scope | Lifetime and storage | Invalidation |
| --- | --- | --- | --- |
| Extracted page | URL + document title + mutation revision, one entry per content script | Until source mutation/navigation, memory only | Relevant DOM change, form change, URL/title change, page reload |
| YouTube transcript | Active video ID and caption revision in React hook | Active source only, React state | Video switch, caption revision, panel unmount |
| Video analysis | Analysis version + provider/model identity + video ID + transcript hash | Panel memory and `chrome.storage.session` | Any key change, browser session end |
| Long-video sections | Analysis version + provider/model + video ID + transcript hash + section range/text hash | Server memory; max 500 sections and 100 complete videos | Key change, server restart, oldest entry eviction |
| Article / X / product analysis | Provider/model identity + source document identity | Panel memory and `chrome.storage.session` | Source or provider/model change, browser session end |
| Product comparison | Normalized product query + SerpApi provider | Panel memory and `chrome.storage.session`, 15 minutes | TTL, product/query change, browser session end |
| Alternatives | Normalized recommendation query/options + SerpApi provider | Panel memory and `chrome.storage.session`, 15 minutes | TTL, source/query/options change, browser session end |
| Ask | Conversation scoped to current source | React state; no generated-answer cache | Source/context change or panel unmount |
| Semantic Memory embeddings | User + saved source/item content hash + embedding model | Supabase | Saved item change/deletion, model change |
| Tracking | Saved tracking records and server check cadence | Local/cloud records; six-hour automatic check cadence | Product change, explicit check (throttled), record removal |

The in-memory and session caches serve different lifetimes: the first avoids an asynchronous storage read while the panel stays open; the second survives panel reopening in the browser session. There is no persistent cache of raw transcripts or page text.

## Development targets

- Opening the panel renders the shell and current source without waiting for Memory, Tracking or provider status.
- Repeated extraction requests on an unchanged page perform one DOM extraction.
- Repeated Understand on an analyzed, unchanged source returns the matching provider/model/source cache entry.
- One ordinary Ask question creates one generation request; a successful gateway response does not trigger fallback.
- Repeated Compare or Alternatives clicks for the same normalized query within 15 minutes reuse the result.
- Idle content scripts send no continuing stream of runtime messages; an invalidated MV3 context stops watchers.

## Repeatable Chrome benchmark

Use an unpacked build from `dist`, open the side panel, and keep Chrome DevTools Network and Performance open for the panel and the inspected tab. For server calls, use the local server terminal. Reload the extension and the test tab before each cold run; repeat the same action without reloading for a warm run. Record extraction calls, caption fetches, AI/provider calls, storage operations, wall time to useful content, and idle CPU. Do not record private page text or credentials in benchmark notes.

1. **Normal webpage:** Open a mostly static page, then reopen the panel. The second extraction should reuse the content-script result until a relevant DOM change.
2. **10-minute YouTube video:** Open a captioned video, wait for Transcript ready, run Understand twice. The second analysis should use the video analysis cache.
3. **60-minute YouTube video:** Run Understand, note section count and provider calls, retry after a transient failure. Completed sections should be reused and full timestamp coverage retained.
4. **Long article:** Analyze a long article, reopen the panel, then navigate to another article. Verify the article cache hit and source separation.
5. **X thread:** Analyze an accessible thread, reopen the panel and switch posts. Verify the matching source identity and no stale result.
6. **Product page:** Observe DOM extraction and product analysis while changing variants. Verify relevant variant changes refresh source data.
7. **Product Compare:** Click Compare twice and reopen the panel inside 15 minutes. The normalized query should not cause duplicate SerpApi calls.
8. **Alternatives:** Repeat the same options, then change one option. Only the changed query should fetch again.
9. **Memory search:** Repeat a query and inspect embedding/index logs. Unchanged saved insights should not be re-embedded by a sync with no changes.
10. **Rapid source switching:** Move among a video, article, product and `chrome://extensions`; inspect for stale UI updates, uncancelled requests, repeated content messages and idle CPU use.

Code inspection and automated tests cover the described invalidation and reconciliation paths. Actual wall time, CPU and provider request counts must be measured in Chrome against representative live pages; they were not available in the build/test environment.

## Remaining costs

- Cloud sync still reads paged full tables. A truly incremental protocol would need explicit cursor/conflict rules and broader schema/sync testing.
- The active YouTube transcript remains in React state only. Revisiting a video after switching away refetches captions; persisting potentially large transcript structures was not justified for this audit.
- The panel JavaScript and Supabase client chunk remain relatively large. Splitting secondary views should follow startup measurements in Chrome, since extra chunks may make warm navigation slower.
- The content script still creates a text-based signature after meaningful mutation bursts; a future targeted source-specific signal may help if Chrome profiling shows it is costly on a particular site.
