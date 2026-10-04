# Aristotle

Start with [How Aristotle works](HOW_ARISTOTLE_WORKS.md), [Architecture](ARCHITECTURE.md), [Data and storage](DATABASE.md), [AI pipeline](AI_PIPELINE.md), and [Development](DEVELOPMENT.md) for a concise guide to the current codebase.

See [Security](SECURITY.md) for trust boundaries, permissions, credential handling, and the local-server threat model.

For the hosted backend, public production extension configuration, migration order, scheduler, CI and first release checklist, use [Deployment](DEPLOYMENT.md). The current [production backend boundary](docs/PRODUCTION-BACKEND.md) explains health-only startup before Supabase Auth is configured. `npm run build` retains local development; `npm run build:production` creates `dist-production` and requires your provisioned HTTPS backend and public Supabase configuration.

Aristotle is a React and TypeScript Manifest V3 Chrome extension with a floating in-page workspace as its primary interface and a native Chrome Side Panel as fallback/debug UI. Both use the same App, feature hooks, account-scoped Project context and validated analysis. The UI never contains an AI provider key.

## Appearance

Open **Settings → Appearance** in Aristotle. Choose a theme from the dropdown or its named swatch; changes apply immediately to the workspace, selection toolbar and native fallback without reloading or requesting AI analysis.

**Graphite** is the default. Other choices are **Violet Glass**, **Midnight Blue**, **Emerald**, **Rose Quartz**, **Amber**, **Frost**, **OLED**, **Aurora**, and **System**. System follows device light/dark appearance; explicit themes stay fixed. Glass intensity offers **Low**, **Balanced** (default), and **High**. Reduced transparency overrides glass with opaque surfaces and removes reflections; reduced motion disables transitions.

Appearance is browser-local, account-independent UI data. It survives reopening, browser restarts and navigation and never enters Projects, Saved, Memory, cloud sync or provider requests. See [Theme architecture and validation](docs/APPEARANCE.md) for implementation details and Chrome retest steps.

## Requirements

- Node.js 22.12+ (Node 24 LTS recommended; see `.nvmrc`)
- npm
- Chrome 116+

## Install and build

```sh
npm install
npm test
npm run build
```

The build runs TypeScript checking and writes the unpacked extension to `dist/` and the local server to `server-dist/`. Rebuild after editing the source, then reload the extension in Chrome.

## Load unpacked in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist` folder inside this project.
4. Pin Aristotle to the toolbar. On a supported webpage, click its icon or the floating **✦** launcher to open Aristotle. **Alt+Shift+Y** toggles the workspace; **Alt+Shift+P** opens the Command Palette; **Alt+Shift+A** opens the native fallback. Existing shortcut assignments may be retained by Chrome: check `chrome://extensions/shortcuts`.

### Floating workspace and native fallback

Each supported tab has one `#aristotle-floating-root`. Its open Shadow DOM contains the launcher, draggable header, resize handle and selection toolbar. The shared React App runs inside a private extension-origin iframe with its own open Shadow DOM. Shadow DOM isolates styles; the iframe's origin isolates Project, Memory and account data. Only the floating document and its exact static dependency graph are web-accessible.

The initial launcher is draggable. Compact defaults to about **360 × 460 px**, prioritizing source, Project and actions/composer. Expanded defaults to **430 × 700 px**, with existing contextual views and resizable dimensions. Drag only the header title region. Arrow keys move the focused header/launcher or resize the focused corner; Shift uses larger steps. Minimize keeps App alive; Hide removes both visible surfaces until the toolbar/shortcut reopens them. Layout is stored only in local UI preferences, independent of accounts/cloud knowledge.

The floating App follows its hosting tab through SPA navigation; the native fallback follows the active tab in its window. Resizing, minimizing and visual-mode switching make no generation requests. Saved, Projects and the active Project retain account-scoped storage; analysis retains its session cache. A full source-page reload recreates App, so transient drafts/conversations may reset.

Native toolbar auto-open is disabled. Protected pages and Chrome Web Store open the fallback directly. If injection fails, the next toolbar click or fallback shortcut opens it. The shell has a fallback control for frame-loading failures. Floating opening closes an existing native panel where Chrome supports `sidePanel.close` (141+); on older Chrome, close the debug panel manually. No popup is introduced.

After updating, reload Aristotle in `chrome://extensions` and **refresh existing source tabs**. Invalid old scripts clean up on detected invalidation (DOM, focus/visibility, or input activity), stop observers/timers/listeners and never resurrect. Context detection uses no repeating polling timer. [Full Step 20B report, validation and exact Chrome checklist](docs/FLOATING-WORKSPACE-20B.md).

### Command Palette

Press **Alt+Shift+P** on a supported webpage, or click **Command** in Aristotle's header. Type to filter extension-owned commands; use ↑/↓ and Enter to run one. Escape backs out of a Project, Theme, or Glass submenu before closing the palette. An unmatched query offers **Ask Aristotle**, which uses the existing Ask composer and enabled Context Tray items. Searching and opening the palette are local; only an explicitly chosen action can start analysis or an Ask request. Chrome can change shortcut assignments at `chrome://extensions/shortcuts`.

### Highlight → Aristotle

Select ordinary webpage text (at least eight non-whitespace characters, up to 8,000). A compact toolbar offers **Ask, Explain, Save, Apply**, with **Simplify** and **Visualize** under More. Narrow viewports move Save/Apply into More. Selection inside forms, editors, hidden content or Aristotle is ignored. Scroll, outside selection, Escape and navigation dismiss the toolbar. Normal Copy and the browser context menu are unchanged.

Selecting text is local. **Ask** opens the existing workspace with a removable selected-text chip and waits for a submitted question. **Explain/Simplify** explicitly call the existing Ask pipeline with the passage and at most 2,000 characters of nearby context. **Visualize** rearranges the captured text through existing visual components without a model request. **Save** retains source references without automatically assigning a Project. **Apply** uses the active Project or the existing chooser. Only explicitly enabled Project context is included in Ask.

After this update, restart the local server with `npm run server:start` in its usual terminal, reload the extension, and refresh source tabs. See the [Step 20C report and live Chrome checklist](docs/HIGHLIGHT-20C.md). No environment or provider settings need to change.

## Development

Run `npm run dev` to preview the interface in a browser. Chrome extension behavior is available from a built and loaded `dist` folder.

### Selective glass materials

Aristotle uses graphite reading surfaces with restrained glass on shell chrome, menus, Project/model pills and the composer. Knowledge cards and Ask answers remain opaque. Tokens are shared through `src/workspace/tokens.css`; the full-page host never blurs the page. CSS supplies opaque fallbacks, reduced transparency/motion and high-contrast focus support. [Design system](docs/GLASS-POLISH.md) and [current floating implementation](docs/FLOATING-WORKSPACE-20B.md).

## YouTube AI analysis

On a YouTube watch page with a ready transcript, **Understand** sends the video ID, title, channel, description, and timestamped transcript segments to the local server. It sends no raw webpage DOM. Gemini analyzes ordinary transcripts in one request. For unusually large transcripts, the server uses larger sequential chunks with original timestamps and combines the results. The output remains validated TL;DR, key ideas, frameworks, important claims, action items, and highlights. Timestamp buttons seek the playing video without reloading the page. A validated result is cached in Chrome session storage by video ID, provider, model, schema version, and normalized transcript hash.

The server now budgets model input with a conservative token estimate, including instructions, metadata, schema, and headroom. A transcript that fits uses one Gemini request. Long transcripts use segment-aligned sections, compact intermediate summaries, and a final merge; group reduction runs only when needed. No partial summary is shown after a failed section. Completed sections are reused on retry while the server remains running. If a request hits a temporary 429 limit, the provider retries at most three times with exponential backoff and honors `Retry-After` or Gemini retry details when they fit within the bounded wait. It does not retry an exhausted daily quota. To inspect server behavior, set `ATREUS_DEBUG=true` in the server's `.env` and restart it. Development logs include model, transcript size and token estimate, single-pass or chunked mode, section/request counts, coverage, and 429 retry decisions; they never include keys. See [AI_PIPELINE.md](AI_PIPELINE.md) for limits and `ATREUS_VIDEO_*` controls.

The server listens only on `127.0.0.1:8765`. Browser analysis requests are restricted to the exact extension origin configured on the server. It supports OpenAI and Gemini through the same video analysis pipeline, schema validation, and transcript chunking. Gemini uses Google's [Interactions API structured output](https://ai.google.dev/gemini-api/docs/structured-output) over server-side REST; no Gemini npm package is needed.

To check long videos in Chrome, rebuild, start the server, and reload Aristotle from `chrome://extensions`. Open a captioned 30–60 minute watch page, wait for **Transcript ready**, and click **Understand**. Watch the section count advance if chunking is needed; completion should say **Entire transcript analyzed**. Check a timestamp pill near the end of the video and ask both “Summarize the whole video” and a question about a late topic. Repeat with a captioned 2+ hour video. With `ATREUS_DEBUG=true`, check the server's `chunkCount`, `providerRequestCount`, and completed coverage. A quota failure should show no partial summary; retry after the quota clears to reuse completed sections while that server process remains running. Switch videos during analysis to confirm the old progress and result disappear.

1. Run `npm run build`, then load the resulting `dist` folder through **Load unpacked** in `chrome://extensions`.
2. On that page, find Aristotle and copy its 32-character **ID**. It can change if you remove and reload the unpacked extension, so check it again after doing that.
3. If `.env` does not exist, copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell, or `cp .env.example .env` in a Unix shell). Keep any existing `.env` and edit it in place.
4. Set `ATREUS_EXTENSION_ID` to that ID and choose one provider in `.env`:

   **Gemini free-tier setup:**

   ```dotenv
   ATREUS_EXTENSION_ID=<your extension ID>
   ATREUS_AI_PROVIDER=gemini
   ATREUS_AI_MODEL=gemini-3.5-flash-lite
   GEMINI_API_KEY=<your Gemini API key>
   ```

   Get an API key from [Google AI Studio](https://aistudio.google.com/apikey). Google lists [`gemini-3.5-flash-lite`](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) as a stable model with structured outputs and a large text input window. If that model is unavailable for your API key, set `ATREUS_AI_MODEL=gemini-3.1-flash-lite` and restart the server; [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) also supports structured outputs. Free-tier access and quotas depend on your project and region.

   **OpenAI setup:**

   ```dotenv
   ATREUS_EXTENSION_ID=<your extension ID>
   ATREUS_AI_PROVIDER=openai
   ATREUS_AI_MODEL=<a Responses API model with structured outputs>
   OPENAI_API_KEY=<your OpenAI API key>
   ```

   Only the key for the selected provider is required. Keep all keys **only in this server-side `.env` file** or your server process environment. Do not use `VITE_` variables or put keys in `dist`, the manifest, or extension source.
5. From this project directory run `npm run server:start` and keep that terminal open. The server prints a specific missing-variable message and exits if setup is incomplete. To check it, open `http://127.0.0.1:8765/health`; it reports the provider and model, never a key.
6. On `chrome://extensions`, click **Reload** for Aristotle. Open a YouTube watch page with captions, open Aristotle with its toolbar icon, wait for **Transcript ready**, then click **Understand**. The analysis appears in the workspace.

After source changes, run `npm run build` again, reload Aristotle, and restart the AI server. To switch providers, change `ATREUS_AI_PROVIDER`, `ATREUS_AI_MODEL`, and the selected provider's key in `.env`, then restart the server. The session cache is scoped by provider and model so a previous provider's analysis is not shown as a Gemini result. `.env` is ignored by Git; `.env.example` contains placeholders only. The server allows CORS only for the exact `chrome-extension://<ATREUS_EXTENSION_ID>` origin and rejects analysis calls with other origins. Keep the local server running for Summarize to work.

If the server is offline, the sidebar tells you to start it. It also reports invalid provider credentials, an unavailable model, rate limits, and malformed AI responses without exposing the key. To add another provider later, implement the `AnalysisProvider` interface under `server/providers/` and select it in `server/providers/index.ts`; the extension UI and API contract can stay the same. This local server is a development architecture; a deployed backend would also need its own authentication, abuse controls, and deployment configuration.

## Article intelligence

Aristotle recognizes substantial `<article>` content, article Open Graph or schema.org metadata, and long-form `main` content with publication signals. Documentation paths with substantial structured content are also recognized. Search, feed, dashboard, social, and shopping pages are excluded where practical. Extraction removes common navigation, sidebars, ads, cookie prompts, recommendations, comments, and repeated paragraphs. The article document retains title, canonical URL, author, publication and dates when available, headings, sections, reading time, and real section IDs. Article content is capped at 150,000 characters to bound extraction and request size. Paywalled or very short articles report unavailable or partial content; Aristotle does not fill in missing text.

On an article, **Understand** requests ArticleAnalysis with TL;DR, core thesis, key ideas, arguments, frameworks, examples, action items, and questions or caveats. Empty sections stay hidden. An ordinary extracted article makes one Gemini generation request. Genuinely larger article documents are grouped by sections and merged with deduplication. The existing provider handles retry and errors. Results are cached for the current Chrome session by canonical URL, article content hash, provider, and model. Changing the content invalidates the cached result. Section pills scroll only when the article supplied a real heading ID.

**Ask** ranks article sections against the question and sends selected excerpts, with grounded section labels when the provider returns them. **Apply** uses the same section-aware retrieval against the chosen Project. You can explicitly save the article source, an individual article insight, or an Ask answer. Saved article knowledge can be assigned to Projects, synced to Supabase, used by Apply, and indexed in Memory through the existing saved-knowledge flow. Browsing an article does not automatically save or index it. News summaries describe source claims; Aristotle does not independently verify them.

To test in Chrome:

1. Run `npm run build`, then `npm run server:start`. Reload Aristotle in `chrome://extensions` and keep the server terminal open.
2. Open a public blog article. Open Aristotle and check **Article** and **Content ready** in Current Page. Click **Understand**. Check the TL;DR and any populated sections. Click a section pill if one appears; it should scroll to the matching heading.
3. Ask a question about one section. Check the answer and any section reference. Save a key idea and the whole source. Assign the saved insight to a Project, then Apply the article to that Project.
4. If cloud sync and Memory are configured, wait for sync and indexing, then find the saved article insight in Memory. The unsaved article body should not appear there.
5. Revisit the same article and click **Understand** to check session reuse. Change to another article and confirm the prior result clears. Try a documentation page, a search page, an ecommerce page, and a paywalled article; the last should show partial or unavailable content rather than an invented summary.

## X / Twitter intelligence

Aristotle recognizes individual status URLs on `x.com` and `twitter.com`, distinguishing them from profiles and feeds. On a status page it reads only currently rendered, visible post elements. It collects post text, author handle, displayed time, status ID, and visible quoted text when available. A thread includes consecutive same-author posts only when a visible reply cue or numbered sequence supports the connection. Unrelated replies are excluded. Numbered threads with missing posts show **Partial thread**. Login-required, deleted, or unreadable posts remain unavailable; Aristotle does not fetch hidden X APIs or bypass access controls.

**Understand** produces a separate structured X analysis: TL;DR, main argument, key ideas, claims, frameworks, examples, action items, and caveats. Source claims remain attributed to the poster. A normal visible post or thread uses one Gemini request. Threads above 60,000 characters are grouped by consecutive posts, analyzed in a few requests, and merged. Session cache identity combines status ID, visible content, partial state, provider, and model. X navigation updates the active source and clears stale analysis, Ask, and Apply results.

**Ask** retrieves relevant visible posts and can return grounded **Post 1**, **Post 2**, etc. references that scroll to those posts while they remain rendered. **Save** stores the whole visible source; the X card also offers **Save root post**, and each analysis insight and Ask answer has its own Save action. Saved X knowledge can be assigned to Projects, used by Apply, synced to Supabase, and indexed by Memory. Visiting or analyzing a post alone does not add it to Memory.

If you use Supabase cloud sync, run [the X source migration](supabase/migrations/20260928000002_x_sources.sql) in the Supabase SQL Editor after the earlier migrations. It extends the `sources.type` constraint to allow `x`. Local-only use needs no database migration.

To test in Chrome:

1. Run `npm run build`, restart the local server with `npm run server:start`, and reload Aristotle in `chrome://extensions`. If cloud sync is configured, run the X migration first.
2. Open a public `x.com/<handle>/status/<id>` page while signed in to X if that post requires it. Open Aristotle and check **X Post** or **X Thread**, the handle, visible post count, and any **Partial thread** note.
3. Click **Understand**. Check TL;DR and populated sections. Click a Post reference to check scrolling. Ask about one visible post and check its grounded reference.
4. Save the root post, a key idea, and the full source. Assign an insight to a Project and Apply the thread. If cloud and Memory are configured, wait for sync/indexing and find the saved insight; unsaved posts should not appear there.
5. Navigate from Post A to Post B using X without refreshing. Confirm prior analysis, Ask conversation, and Apply result clear. Try a profile, home feed, search results, a deleted post, and a login-required post; these should not produce fabricated thread analysis. Repeat on a public `twitter.com` status URL if it resolves in your browser.

## Project layout

- `src/components/` — shared workspace and side-panel UI components
- `src/App.tsx` — panel state and local interactions
- `extension/manifest.json` — Manifest V3 settings, emitted into `dist`
- `extension/sidePanel.ts` — floating toolbar and native fallback/shortcut routing
- `extension/background.ts` — service worker and existing tracking/caption integrations
- `src/hooks/useCurrentPage.ts` — watches the active tab and refreshes page metadata
- `src/lib/currentPage.ts` — page type classification
- `src/content/` — DOM extraction and the Manifest V3 content script
- `src/types/pageContent.ts` — typed extraction payloads and messages
- `src/hooks/usePageContent.ts` — content requests and React state for the active tab
- `src/youtube/` — video ID detection, caption-track retrieval, and transcript parsing
- `src/hooks/useYouTubeTranscript.ts` — per-video transcript state and cancellation
- `src/types/youtube.ts` — typed transcript segments and state
- `src/ai/` — typed video analysis contract, request validation, chunking, and extension client
- `src/article/` — article detection, document cleanup, structured analysis contract, cache identity, and section scrolling
- `src/x/` — visible X post and thread identity, assembly, validation, analysis client, and post scrolling
- `src/content/extractX.ts` — isolated X DOM selectors and visible-post extraction
- `server/xAnalysis.ts` — X analysis, post grouping, and structured validation
- `server/articleAnalysis.ts` — article analysis and section-aware long-content handling
- `server/articleSchema.ts` — structured article output schema
- `src/hooks/useVideoAnalysis.ts` — analysis state, cancellation, and session cache
- `src/components/VideoAnalysis.tsx` — compact analysis sections, timestamp controls, and individual Save actions
- `src/saved/` — typed local saved-insight model, storage, source opening, and React state
- `src/projects/` — typed local Projects storage, insight relationships, and React state
- `src/components/SavedView.tsx` — compact Saved list with source, timestamp, and removal actions
- `src/components/ProjectsView.tsx` — compact project list, editable details, and linked knowledge
- `src/youtube/seekToTimestamp.ts` — same-page YouTube seeking
- `server/` — local HTTP API, long-transcript pipeline, and server-side provider adapters
- `server/config.ts` — server-only `.env` loading and startup validation
- `.env.example` — placeholder server configuration; copy to Git-ignored `.env`
- `vite.server.config.ts` — separate server bundle configuration
- `vite.config.ts` — Vite build configuration for the panel and service worker

The extension requests `tabs` for active-tab title, URL, and favicon data. It requests `scripting` plus HTTP/HTTPS host access for article detection and to inject the content script into tabs that were already open. `webRequest` observes YouTube caption URLs, and `storage` keeps recent token-bearing requests in session storage and saved insights in local storage. The manifest also runs `contentScript.js` automatically on normal web pages. Restricted Chrome pages show **Page unavailable**.

The content script returns a structured payload with page title, description, canonical URL, language, headings, selected Open Graph fields, and cleaned readable text. On YouTube watch pages, it also collects available video title, channel, description, ID, and URL. Main text is capped at 30,000 characters and article text at 10,000 characters. The shared App stores the payload in React state and shows only **Content ready** or **Content unavailable** in the Current Page card. Dynamic page changes trigger another extraction.

On a YouTube watch page, Aristotle reads caption tracks from the page's player data, then asks YouTube's current transcript panel endpoint for timestamped segments in the page context. If that fails, it tries the available caption tracks as JSON3, WebVTT, or XML. Some caption URLs need a proof token that is absent from the player metadata. The service worker passively observes completed YouTube caption requests that contain this token and stores their URLs in Chrome's session storage for the current tab and video. It uses an observed URL only within five minutes of that request. If such a request arrives while the panel is open, transcript loading retries automatically. Transcript segments and full text stay in React state; the card shows only **Transcript loading...**, **Transcript ready**, or **Transcript unavailable**. SPA navigation clears the previous video's state before loading the next one. No transcript is extracted from the YouTube homepage.

## Ask Aristotle

Type a question in the bottom composer and press Enter, or click a suggested prompt to ask it immediately. Shift+Enter adds a new line. On a YouTube watch page, Ask waits for the transcript that matches the current video ID. On other websites, it waits for extracted page content. The conversation clears when the active video or webpage URL changes; an in-flight answer is cancelled when its source changes. The video analysis stays visible above the chat, and answer timestamps seek the current video.

Ask uses `POST /api/ask` on the same local server. The extension sends structured current-source data to that server, with no raw DOM or API key. The server splits transcript segments or article text into roughly 2,400-character chunks, scores them against the question, and sends up to three matching chunks (or four spread across the source for a broad question) to the selected AI provider. Questions about a video time choose the nearby transcript. Existing video analysis, when available, contributes only its TL;DR and key ideas. A normal question makes one Gemini request, subject to the provider's existing bounded 429 retries. Answers must use supplied evidence; unsupported questions should say the source does not provide enough information. The server validates structured output and accepts timestamp references only near the selected transcript segments.

For Ask diagnostics, set `ATREUS_DEBUG=true` in the local `.env` and restart the server. The server terminal then logs the Ask request ID, source type and safe source ID, selected model, retrieved chunk count and approximate context size, Gemini request attempts and HTTP statuses, safe Gemini error code/message, retry decisions, and final error category. It does not log API keys, request headers, full questions, or page/transcript text. An `HTTP 400` from Gemini is reported as an invalid provider request; a malformed Gemini response is reported separately. A network error means the server received no HTTP response from Gemini, and its underlying connection cause appears in the debug log.

For diagnostics, build with `VITE_ATREUS_DEBUG=true npm run build` (PowerShell: `$env:VITE_ATREUS_DEBUG='true'; npm run build`), reload the extension, and inspect the floating extension-frame or native fallback console. Logs show the video ID, track count and kinds, selected track, panel and caption fetch status and body length, parse result, and a failure reason: `no_captions`, `metadata_not_found`, `fetch_failed`, or `parsing_failed`. Signed caption URLs, proof tokens, and authorization headers are not logged. If both the transcript panel and caption track requests fail, Aristotle shows **Transcript unavailable**.

Suggested prompts now ask about the current source. AI requests occur only when the user asks a question or clicks **Understand** on a YouTube video, and only through the configured local server.

## Save insights

The **Save** quick action stores the current page or video using its existing title, URL, channel, description, or ready analysis summary. It does not start an AI request. Each video analysis insight and Ask assistant answer has its own small **Save** control. Saved answers include their available video timestamp; user questions are not saved as separate insights.

Open the **Saved** tab in the sidebar to see saved items from any page. Each card can open its source, jump to its YouTube timestamp, or be removed. Jump seeks the current video in place when possible; otherwise it opens the saved video at that time. Saved items persist across tab changes and browser restarts in extension-local `chrome.storage.local`. Signed-in accounts also sync selected saved items to Supabase after cloud setup. Repeated manual saves of a video use its video ID; repeated saves of another page use its URL without the fragment. Individual insights use source, timestamp, and normalized content for deduplication. Invalid stored entries are skipped safely.

To test in Chrome, run `npm run build`, reload Aristotle on `chrome://extensions`, then open a captioned YouTube video. Click **Understand**, save one insight and the current video, then ask a question and save an assistant answer. Open **Saved** to verify the source details and timestamp, click **Jump to time**, save the same item again to confirm it stays a single entry, and remove an item. Reload the side panel or Chrome and check that the remaining entries are still present. Repeat the main **Save** action on an ordinary webpage.

## Projects

Open **Projects** in the sidebar and choose **New Project**. Name is required; type, description, goals, and context are optional. Goals are entered one per line. These fields stay under your control: browsing and AI analysis never change project context automatically. Open a project to edit it or view its saved knowledge.

In **Saved**, choose **Add to Project** on any card to add or remove it from one or more projects. **New Project** in that chooser creates a project and adds that insight to it. A project detail shows its linked insights with source and timestamp actions. **Remove from project** keeps the insight in Saved. **Delete Project** asks for confirmation, removes its links, and keeps every saved insight.

Projects persist in `chrome.storage.local` under `atreus_projects_v1` for signed-out use, and under account-scoped local keys while signed in. Saved insights hold optional `projectIds`; projects do not copy insight content. Project records and links survive tab changes and browser restarts. Current page data and project data remain separate.

To test, rebuild and reload Aristotle, create a project, edit its details, save an insight, and use **Add to Project**. Create a second project and check that the insight appears in both. Remove it from one project and confirm it remains in Saved and in the other project. Test **Open source** and **Jump to time** from project detail. Delete a project, confirm the prompt, and verify its saved insights remain available. Reload the sidebar or Chrome to check persistence.

## Apply to Context

On a current webpage or YouTube video, click **Apply** and choose one Project. Individual video analysis insights and Ask assistant answers also have **Apply to Project** actions. If you have no Projects, the chooser offers **New Project**. Creating one from Apply continues with that source. A full YouTube Apply waits for the current video's transcript; an individual insight or Ask answer can be applied directly without sending the full transcript.

Apply combines three labeled inputs: selected current-source excerpts, the chosen Project's user-entered details, and at most four locally ranked Saved Insights assigned to that Project. YouTube and webpage excerpts use the same small-chunk retrieval as Ask, guided by the Project's goals and context. Individual insights and answers use their own text as the primary source. Other Projects and their insights are not sent. A normal Apply makes one provider request; sparse Projects with no description, goals, or context receive a prompt to add details without an AI request. Apply does not edit Project context or Saved Insights.

The local server handles `POST /api/apply` under the same extension-origin check as Ask. It uses the selected provider, bounded Gemini 429 retries, a dedicated structured JSON schema, and response validation. The compact result shows an overview, applications, experiments, metrics, caveats, and next actions. Video timestamps are clickable only when they match supplied source timestamps. Navigation or a changed page context cancels and clears an in-flight Apply result.

After `npm run build`, restart the local server with `npm run server:start` so the new endpoint is active, then reload Aristotle in `chrome://extensions`. Open a captioned YouTube video, choose **Apply**, and select a Project with goals or context. Check the result and seek pills. Apply one analysis insight and one Ask answer, then switch videos while an Apply request is running to verify stale output does not appear. Repeat on an article. Set `ATREUS_DEBUG=true` in the server `.env` for request counts and context-size diagnostics; logs exclude keys and source text.

## Supabase cloud sync

Cloud sync is optional. Without Supabase settings, Aristotle continues to save Projects and Saved Insights locally. When signed in, the account control under the header shows **Syncing**, **Synced**, **Offline**, or **Sync failed**. Local changes remain usable during an outage and retry when the browser reconnects or the user chooses **Sync now**.

1. Create a Supabase project. In its **SQL Editor**, run [the initial migration](supabase/migrations/20260928000000_initial_cloud.sql) once. It creates `profiles`, `projects`, `sources`, `saved_insights`, `project_insights`, and `applied_results` with owner-scoped Row Level Security. `project_insights` uses composite foreign keys so a relationship cannot cross account ownership.
2. In **Authentication → Providers**, enable Email/password. If email confirmation is enabled, confirm the link in your email before signing in through Aristotle. Password recovery and social login are not part of this version.
3. In **Project Settings → API**, copy the **Project URL** and the public **anon/publishable key**. Put them in the Git-ignored `.env` at the project root:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
   ```

   Keep the existing `ATREUS_*` and AI provider settings in `.env` for the local AI server. Never put a Supabase service-role or secret key in a `VITE_` variable. The public key is visible in the extension; database access is protected by RLS.
4. Run `npm install` and `npm run build`. Open `chrome://extensions`, enable Developer mode, load `dist` as unpacked if needed, and click **Reload** on Aristotle. The local AI server still starts with `npm run server:start`; cloud sync itself talks directly to Supabase.
5. In expanded Aristotle or the native fallback, select **Sign in** and create an account or sign in. On the first sign-in with existing guest data, choose **Import** to copy local Projects, Saved Insights, and links to the account, or **Keep local** to leave guest data separate. Guest data remains in Chrome storage after import. Signing out returns to the guest cache; signing into another account opens that account's separate cache.

The sync compares `updatedAt` and `updated_at`; the newer record wins. Soft-delete timestamps prevent deleted Projects and insights from reappearing on the next sync. Stable UUIDs and upserts make repeat syncs idempotent. Sources are shared by YouTube video ID or normalized page URL, while project links are separate rows. Apply results are queued locally and uploaded only when the user intentionally runs Apply while signed in. Current page detection, raw browsing history, full page text, and transcripts are not uploaded by background sync. The existing local AI server still receives selected source excerpts only for explicit AI actions.

To test across Chrome profiles: sign in on the first profile, create a Project, save an insight, assign it to that Project, and wait for **Synced**. Load the same built extension in a second profile, sign in as the same user, and check that the Project, insight, source, and relationship appear. Delete the insight on one profile and choose **Sync now** on the other; it should disappear. Try offline mode: save locally, reconnect, and wait for **Synced**. Run Apply while signed in and check `applied_results` in the Supabase table editor. Repeat with a second Supabase user to confirm that the first user's rows are not visible. RLS should remain enabled on every table.

## Semantic memory

Memory searches only knowledge you intentionally saved: Saved Insights, signed-in Apply results, and user-written Project details. Current pages, browsing history, raw DOM, and transcripts are not indexed. The **Memory** tab offers search across all saved knowledge or one Project, plus **Ask memory** for a grounded answer with source references. Current-page Ask, Saved, and Projects still work when memory is offline.

### Setup

1. Complete the Supabase cloud-sync setup above. Run [the semantic memory migration](supabase/migrations/20260928000001_semantic_memory.sql) in Supabase SQL Editor after the initial migration. It enables pgvector in the `extensions` schema, creates `memory_items` with a 768-dimensional vector, enables RLS, and adds the owner-filtered `search_memory` function. Do not disable RLS.
2. In the Git-ignored project `.env`, keep `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `GEMINI_API_KEY` filled in. Add:

   ```dotenv
   ATREUS_EMBEDDING_PROVIDER=gemini
   ATREUS_EMBEDDING_MODEL=gemini-embedding-2
   ```

   The same server-side `GEMINI_API_KEY` is used for Gemini embeddings. No embedding key is sent to the extension. `gemini-embedding-2` and its 768-dimensional output are documented by [Google](https://ai.google.dev/gemini-api/docs/embeddings); check [current pricing and free-tier availability](https://ai.google.dev/gemini-api/docs/pricing) for your region and project.
3. Run `npm run build`, restart the local server with `npm run server:start`, and reload the unpacked extension in `chrome://extensions`. `GET /health` reports `memory: "configured"` when the local server has the required settings.

After each successful cloud sync, the side panel requests a small indexing batch from the local server. The server validates the Supabase session, reads only that user's cloud records through RLS, and generates at most three embeddings per batch. It waits about 20 seconds before the next batch. Reopening Aristotle or choosing **Sync now** resumes an interrupted backfill. A stable `(user_id, source_type, source_id)` key prevents duplicates. Changed text is re-embedded; project links and source metadata update without an embedding call; deleted source records remove their memory items. Save itself finishes locally without waiting for indexing.

`memory_items` stores a short normalized text representation, source and Project references, content hash, embedding model, and vector. It does not copy a full transcript. The SQL function filters by the signed-in user and optional Project/source types, then scores candidates with 80% vector cosine similarity and 20% exact-term overlap. An exact title phrase gets a small additional boost in the server. A Project scope includes its context, linked insights, and Apply results for that Project. A change of embedding model requires re-embedding existing items; the indexer detects model mismatch and does that gradually.

**Ask memory** embeds the question, retrieves at most eight matching memory items, and sends only those short excerpts to the configured AI analysis provider. It validates the returned citation IDs against the retrieved items. If the saved material does not support an answer, it reports insufficient saved knowledge. Project context is labeled as user-written background, not external source evidence.

### Chrome test

1. Sign in, create a Project with goals/context, save a video insight, link it to the Project, and run Apply. Wait for **Synced** and for **Indexing saved knowledge...** to clear.
2. Open **Memory**. Search a distinctive term from the saved insight, then select the Project and repeat. Confirm the source title, Project, and video timestamp appear. Use **Open source** to check the timestamp link.
3. Ask a question supported by the saved items and inspect its cited sources. Ask an unrelated question and confirm it does not invent saved knowledge.
4. Remove the saved insight, sync again, and confirm it disappears from Memory search. Move another insight out of the Project and confirm it disappears from that Project's scope while remaining in all-memory search.
5. Disconnect the network, confirm Memory reports that search is unavailable, then reconnect. Saved and Projects should still work. Sign in as another Supabase user and confirm the first user's memory is not visible.

## Shopping intelligence

Aristotle reads product data from the current page when you open an individual product. It prefers schema.org Product JSON-LD, then Product microdata and Open Graph fields, with small optional selectors for Amazon, Flipkart, Myntra, AJIO, Nike, Adidas, and Puma. A generic store can work without a retailer adapter if it publishes Product structured data. Search results and product listings receive a separate page label and do not trigger full product analysis. Pages with no reliable product title remain ordinary pages or ecommerce pages without a Product Intelligence card.

The product document records title, retailer, brand, listed and original prices when present, availability, SKU/model, rating and review count, description, features, specifications, visible variant choices, images, category, seller, and extraction time. Missing fields stay absent. The content script reads visible page and metadata only; it does not click variants or interact with carts and checkout. Common tracking query parameters are removed from the product identity; variant parameters are retained. Identity prefers retailer plus SKU/product ID, then a normalized same-site canonical URL. A change in product data invalidates the analysis cache, while repeated **Understand** clicks on unchanged data reuse the session result.

On a product page, **Understand** sends the cleaned product facts to the local AI server for a single structured Gemini or OpenAI request. The existing provider retries and error handling apply. The result shows overview, strengths, considerations, intended uses, key specifications, value notes, and questions to verify; empty sections are hidden. Seller claims are treated as claims. Aristotle has no independent product tests, price history, or live stock verification.

**Ask** uses this structured product document rather than raw page text, and says when the page does not provide enough evidence. **Save** stores the product source and description/specs. Each analysis insight and Ask answer can also be saved. Saved product knowledge can be linked to Projects and later indexed by Memory; merely viewing a product does not add it to Memory. **Apply** passes the product facts plus the selected Project context through the existing Apply route. Changing product or variant clears stale conversation and Apply context.

For signed-in product saves, run [the product source migration](supabase/migrations/20260928000003_product_sources.sql) in Supabase SQL Editor after the X source migration. It permits `product` rows in `sources` while retaining existing source types. Local saves work without Supabase.

### Test in Chrome

1. Run `npm run build`, start the local server with `npm run server:start`, then open `chrome://extensions` and select **Reload** for Aristotle. If this is a new profile, use **Load unpacked** on the `dist` directory first.
2. Open a product detail page (for example an Amazon or Flipkart product) and open Aristotle. Confirm the Current Page badge says **Product** and the Product Intelligence card shows available title, retailer, price, and availability without invented fields. A product with no listed price should still open if other reliable product signals exist.
3. Select **Understand**. Confirm the overview and nonempty sections appear. Select **Understand** again and check the server development log (`ATREUS_DEBUG=true`) for no second provider request on unchanged data.
4. Ask about a specification and about a price at another store. Before running Compare, the first answer should use the page's product facts and the second should say cross-store information is unavailable. Save the product, a strength, a specification, and an Ask answer. Open **Saved**, attach one to a Project, and confirm the source opens correctly.
5. Select **Apply**, choose a Project with goals or context, and verify the response refers to both the product facts and that Project. If cloud sync and Memory are configured, wait for sync and index, then search for a distinctive saved product term. A product that was only viewed should not appear in Memory.
6. Move to another product or select a different variant on the same page. Confirm prior analysis and chat no longer appear for the new product. Visit a shopping search/listing page, an ordinary article, YouTube, and `chrome://extensions` to confirm each keeps its existing behavior.

## Cross-store product comparison

Comparison is optional and uses a server-side product search provider. The current adapter uses [SerpApi Google Shopping](https://serpapi.com/google-shopping-api) to discover public results and [Google Product seller offers](https://serpapi.com/google-product-api) to resolve retailer links when available. Aristotle makes one Shopping query and at most two product-offer queries for plausible results. It does not crawl retailer sites or send an AI request for comparison. The provider interface in `server/shopping/providers/types.ts` can be implemented by another approved product data source later.

Add `SERPAPI_API_KEY=YOUR_KEY` to the Git-ignored project `.env` and restart the local server. This key is optional for every other Aristotle feature, stays on the local server, and is never bundled into the extension. Without it, Compare shows a configuration message. The server accepts comparison requests only from the configured Chrome extension origin. Provider quota, malformed results, offline operation, and timeouts are shown as errors; no alternative offers are fabricated.

On an individual product page, select **Compare**. Aristotle builds a query from product title, brand, model, SKU, category, and selected variants. It accepts direct retailer links only, rejects different brands/models and known storage, size, color, pack, configuration, edition, or audience mismatches, then ranks remaining listings by title and identity evidence. Unknown variants are labeled **Possible match** and are excluded from the lowest-found calculation. The comparison displays current and found prices, optional original prices, match confidence, and **Open** links. A numerical lowest and potential difference require a current price and a high/exact listing in the same currency; Aristotle does not convert currencies. Prices and availability may change, and “lowest found” covers only these results.

Comparison results are cached in Chrome session storage for 15 minutes, keyed by the current product facts, selected variant, and provider query. Navigation or a changed variant clears the displayed result. Repeated clicks use the cache and do not repeat the provider search during that TTL. **Save comparison** stores a short timestamped source-linked summary, which can be assigned to Projects and synced/indexed through the existing Saved flow. **Apply to project** sends that focused summary. A full product Apply and subsequent Ask also receive a compact comparison context when one is available. Neither action claims a cause for price differences without evidence.

### Compare in Chrome

1. Run `npm run build`, start or restart `npm run server:start`, and reload Aristotle in `chrome://extensions` (or use **Load unpacked** on `dist` for a new install).
2. Open an individual product page with a selected variant and price. Open Aristotle and choose **Compare**. Confirm you see direct retailer listings with prices and confidence labels, or **No reliable matching listings found**. When the provider key is absent, confirm you see its setup message.
3. Open a found listing, verify it is a retailer product page, and check the brand, model, variant, seller, current price, and availability there. The comparison is a discovery aid, not a purchase guarantee.
4. Choose **Compare** again and verify the local server makes no new provider search within 15 minutes. Change storage, size, or color, or navigate to another product; the old result should disappear. A different currency or missing price should not generate a numerical difference.
5. Ask “Which listings are the same variant?” and “Why is this one cheaper?”; the answer should distinguish verified matches from possible ones and should not invent a reason for the difference. Save the comparison, assign it to a Project, and Apply it. If cloud sync and Memory are configured, confirm it appears there only after saving.

## Opt-in price tracking and alerts

On an individual product page, **Track price** opens a small form. Choose **Current retailer only** or, after Compare has found a high/exact same-currency listing, **Lowest verified matching listing**. Choose a target price, a percentage drop from the starting price, or history without an alert. Tracking starts only when you select **Start tracking**; ordinary browsing never creates price records. The current displayed product price is the first observation and the fixed baseline for percentage alerts. Changing a variant creates a separate identity and history. A known variant conflict, possible match, missing price, ambiguous currency, or out-of-stock result cannot trigger a price alert.

The local server owns provider calls, snapshots, alert evaluation, and six-hour scheduling. It reuses the SerpApi search adapter, makes no Gemini request for a price check, and takes at most one provider search operation per tracked product check (the adapter can make one Shopping request and up to two seller-offer requests). A valid observation creates a snapshot when price, availability, seller, retailer, original price, or listing URL changes, or after a 24-hour heartbeat. Provider failures leave history intact and mark the last check as failed. **Check now** performs an explicit check, limited to once every 15 minutes per product. The **Tracking** tab displays tracked products, 30-day low/high, change from baseline, a small history chart, check status, and pause/resume/delete controls. Deletion asks whether to remove tracking and all history.

When Chrome is available, its background alarm requests due checks and delivers pending alert events through Chrome notifications. Notification delivery is an adapter in `extension/priceNotifications.ts`; the backend stores alert events and delivery receipts, so a failed notification is visible for retry. A target or percentage alert fires only when its condition crosses from unmet to met, then waits for the condition to clear before it can fire again. Clicking a notification opens the recorded retailer listing. Opening the side panel is not needed for the background alarm, but the local server must be running for checks.

Guest tracking is persisted by the local server in the Git-ignored `.atreus-tracking.json`; the extension keeps a separate account-scoped cached view in Chrome storage, which remains readable if the server is temporarily offline. Signed-in tracking uses Supabase tables and the user's access token. Run [the price tracking migration](supabase/migrations/20260929000004_price_tracking.sql) after the product source migration. It creates `tracked_products`, `price_snapshots`, `price_alerts`, and `alert_events`, with owner-scoped RLS and composite owner foreign keys. Existing Saved, Projects, Cloud Sync, and Memory flows are unchanged. **Save finding** intentionally saves a concise price change through Saved Insights; snapshots themselves are never auto-indexed into Memory. On the current product, **Apply to project** can use that finding.

For development, the local server can run scheduled checks for guest records while it stays running. A signed-in Chrome installation also requests due checks hourly without an open sidebar. `POST /api/tracking/due` accepts a test scheduler run with HTTP 202 while the server completes due checks; it respects each product's next-check time. The extension checks for new alert events again two minutes later, without keeping its background worker awake for provider calls. To monitor signed-in products independently of Chrome, deploy the local server's scheduler code as a persistent cloud worker with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SERPAPI_API_KEY`, and a **server-only** `SUPABASE_SERVICE_ROLE_KEY`. The service role must never be placed in a `VITE_` variable or bundled into the extension. That worker can enumerate due products while all user-facing table access remains protected by RLS. Continuous monitoring while the computer is off requires this deployment. Chrome notifications cannot appear while Chrome is closed; a future push or email delivery adapter is needed for immediate off-device alerts. Until then, events remain pending for delivery when Chrome runs again.

### Test price tracking in Chrome

1. Add `SERPAPI_API_KEY` to the Git-ignored `.env`. For signed-in cloud tracking, run the price tracking SQL migration in Supabase first. Run `npm run build`, restart the local server with `npm run server:start`, and reload Aristotle at `chrome://extensions`. A new installation can use **Load unpacked** on `dist`.
2. Open a product with a visible price and currency. Choose **Track price**, select a target, percentage drop, or history-only rule, and start. Confirm the first point equals the current page price and the baseline stays fixed.
3. Select **Check now**. Confirm a valid same-retailer or lowest-match offer creates a point only when meaningful data changes. If no matching listing is available, confirm the status explains why and the chart gains no fake point. A second immediate check should be rate limited.
4. Open **Tracking** to inspect the chart and 30-day values. Pause, resume, then delete a test product after reading the history-deletion confirmation. Change the product variant and confirm it is not mixed into the old series.
5. Ask “Has this gotten cheaper?” and “What is the lowest price we've recorded?”; these numerical questions use stored observations without Gemini. Save a price finding, assign it to a Project, and Apply it on the current product. If signed in, verify the tracking rows belong to your user and are invisible to a second Supabase user.
6. Leave the sidebar closed but Chrome and the local server running. The hourly background alarm can run due checks and display a notification when a rule is newly met. Stop the server and verify cached history remains readable with an offline message; restart it to resume checks.

## Product alternatives

On an individual product page, **Alternatives** opens a compact request form. Choose Similar, Cheaper, Better value, Better specs, or Custom; optionally enter a maximum price, required features, excluded brands, minimum storage or battery life, and a short request. Aristotle recognizes bounded phrases such as “under ₹8,000”, “at least 256GB storage”, “at least 30h battery”, “must have ANC”, “cheaper”, and “better battery life”. It rejects unclear extra instructions instead of silently treating them as verified filters. If the page does not identify a category, name one in the request. These searches use **zero Gemini calls**.

The server builds a category and attribute query and uses the existing product-search provider. It filters results by category, budget, currency, required features, variants, storage, battery, availability, and excluded brands before deterministic ranking. Alternatives are different products; the exact-product comparison matcher is not used to decide eligibility. Only direct retailer listings with a stated comparable price can appear. Sparse provider data may mean no result: Aristotle does not fill in unknown specifications or claim that the results cover every store. The UI shows factual reasons and tradeoffs from listed data, and a small comparison for up to three selected alternatives. Missing comparison facts appear as **Unknown**.

Recommendation results are cached for 15 minutes by current product facts, normalized constraints, and provider query. Editing any filter clears the displayed result and its Ask context; a changed product or variant clears it too. Ask can answer supported questions about the displayed alternatives, such as listed battery figures, which options passed the hard requirements, and why a named option was shown, without Gemini. **Save** records an individual option, the request/result, or a selected comparison as a source-linked Saved Insight. **Apply to project** uses that focused insight and the existing Project flow. Neither action runs automatically. **Track price** converts a priced retailer candidate into a ProductDocument and starts the existing same-retailer, history-only tracking flow; choose a target alert later from the tracked product page if desired. Opening an alternative uses its retailer URL. Provider credentials remain on the local server.

### Test alternatives in Chrome

1. Set `SERPAPI_API_KEY` in the Git-ignored `.env`, run `npm run build`, restart `npm run server:start`, and reload Aristotle in `chrome://extensions` (or load `dist` unpacked).
2. Open a product page with a recognized category and choose **Alternatives**. Try Similar with a budget, then Cheaper and a required feature. Confirm incompatible categories and products over budget do not appear. If a query returns no valid listings, Aristotle should say so instead of filling the list.
3. Change the budget or required features. The old result should disappear until you choose **Find alternatives** again. Repeating an unchanged search within 15 minutes should reuse the session result.
4. Select up to three results for the compact comparison. Check that missing specs read **Unknown**. Ask “Which one has better battery life?” and “Why did you recommend [exact option name]?”; answers should use only listed facts.
5. Save an option and a comparison, assign them to a Project, and intentionally Apply one. Choose **Track price** on a priced option and find it in the Tracking tab. Open the retailer link to verify its listed product and variant. Stop the local server and confirm Alternatives shows the offline error for an uncached request; existing Saved and Tracking data remain available.
# Performance testing

The [Step 17 performance audit](PERFORMANCE.md) records bundle sizes, cache lifetimes, remaining costs, and a repeatable Chrome benchmark checklist.

## Active Project context and Explain as

Select an existing Project (or **No Project**) in the compact Current view bar. Selection restores locally for the same account. **Use Project Context** explicitly includes goals, relevant linked Saved knowledge and available Project Memory in Ask; Understand stays source-only. Apply defaults to that Project, while **Choose another for Apply** retains the chooser. **Visualize for Project** opens a grounded Apply result as an infographic.

Existing results offer an **Explain as** selector with applicable Normal, Simple, Framework, Concept Map, Timeline, Comparison, Process, Interactive Cards and Infographic modes. Conversion is local and deterministic: format changes make no AI request. Save stores searchable knowledge and source references, never images/SVG. Memory keeps All memory available alongside This Project. No new package or environment variable is needed.

See the [Step 20A implementation report and exact Chrome checklist](docs/STEP20A.md) for architecture, supported formats, grounding, accessibility, account behavior, changed files and validation.

