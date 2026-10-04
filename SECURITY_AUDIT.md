# Step 18 security audit — Aristotle

Reviewed on 2026-09-30. Scope: packaged MV3 extension, local server, multi-provider generation gateway, Supabase Auth/cloud/Memory, shopping providers, tracking, and generated output. This pass extends the existing security protections; it does not add product features or change layouts. Legacy configuration and persisted identifiers are unchanged.

## Threat model and findings

Untrusted input includes pages/DOM, captions, posts, product facts and URLs, prompts/project text, AI output, provider errors, and custom endpoint responses. Assets include server credentials, Supabase sessions, account-scoped knowledge/projects/Memory/tracking, and preferences. Attack paths reviewed include message spoofing, HTML/code injection, wrong-origin local requests, cross-account async races, SSRF/DNS rebinding, credential-bearing redirects, provider error reflection, and malformed requests.

Severity reflects the current local-development deployment and exploitation prerequisites.

| Finding in this pass | Severity | Fix |
| --- | --- | --- |
| Queued/in-flight storage mutations could read user A's records then recompute a key for user B. Late mutation and Memory/Apply/tracking results could repopulate another account's UI. | High | Capture account revision before queuing; reject changes including A→B→A; preserve the captured storage key; guard imports/tombstones/Apply queues/sync and UI completion; clear transient account state. New tests exercise pending and queued writes. |
| Compatible endpoints allowed arbitrary localhost services, and hostname validation did not reject private DNS results. | Medium | Compatible endpoints now require public HTTPS. Connection-time DNS rejects private/reserved/mapped/mixed results and pins those approved results to the socket. No redirects; Ollama alone has a loopback exception. |
| A provider-controlled Gemini error code was reflected into client errors. Debug redaction missed ordinary `Bearer value` syntax and credentials for other configured providers. | Medium | Client errors use fixed HTTP/category messages. Debug logs redact all configured server secrets, bearer/JWT/key patterns, and labeled sensitive fields before truncation. Tracker server logs use the same redaction. |
| Supabase and local-server clients used default redirect behavior while carrying tokens, provider preferences, or Supabase API-key headers. | Medium, conditional on a redirecting/compromised endpoint | All affected requests reject redirects, including server service-role Supabase calls. Credentials are still sent to their intended configured service. |
| Parsing the HTTP target occurred outside error handling; malformed absolute targets could produce an unhandled rejection. | Medium local denial of service | Accept origin-form paths only and return a fixed 400 response for invalid targets. Smoke tests verify the server remains healthy afterward. |
| Editable text or textarea content outside a `<form>` could enter readable-text extraction. | Low privacy risk | Exclude form controls and editable regions in addition to existing form/hidden/script exclusions. |

All findings above were fixed. Earlier safeguards remain: trusted-panel sender checks, quiet invalid-context cleanup, safe retailer/source URL opening, restrictive MV3 CSP, exact Origin/Host checks, loopback binding, provider redirect rejection, ownership migrations, and deleted-source filtering in Memory search.

## Boundaries reviewed

### Chrome permissions and messaging

The complete permission rationale and narrowing decisions are in [SECURITY.md](SECURITY.md). Retained: `sidePanel`, `tabs`, `scripting`, `webRequest`, `storage`, `alarms`, and `notifications`. `activeTab` is absent. Any-webpage extraction still requires broad HTTP(S) hosts; narrowing that scope needs an explicit per-site permission workflow. No permission was proven unused.

Privileged extraction and alert commands require this extension's packaged side-panel sender, known message type, and expected context. Panel notices require this extension and the appropriate tab/window. No generic command dispatcher, externally-connectable endpoint, runtime port, or webpage-to-storage/server command bridge exists. MutationObservers and delayed notifications stop after extension-context invalidation. DOM and AI text render through React as text; source review found no `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `eval`, or `new Function` execution path. MAIN-world YouTube inspection runs packaged functions with bounded data, not page-supplied executable code.

### Local server and routes

The server binds `127.0.0.1:8765`, validates Host, and requires the configured extension Origin for privileged routes. Wrong-origin health requests also fail; no-Origin health is an intentionally public local diagnostic. All analysis/Ask/Apply/shopping/progress routes are extension-origin restricted. Memory requires a verified Supabase token. Tracking is either extension-restricted guest access or verified account access; a bad token cannot become guest access. The route-by-route classification is in [SECURITY.md](SECURITY.md).

JSON bodies retain the 8 MB cap and route schema validation. Normal video clicks are deduplicated and cached; long-video worker concurrency is capped at two, retries are bounded, and client disconnects abort work. Memory indexing deduplicates per user and limits embedding batches. Tracking retains its 15-minute Check Now throttle and bounded scheduled batches. There is no public deployment or general-purpose network fetch route.

### Supabase ownership and account privacy

All 11 user tables have RLS, authenticated owner policies for SELECT/INSERT/UPDATE/DELETE, and write checks. Profiles use `id = auth.uid()`; other rows use `user_id`. Source/project/insight/tracking/alert relationships use composite owner foreign keys. Memory additionally checks source and project ownership and uses a security-invoker search function.

The existing `20260930000005_memory_visibility.sql` migration hides soft-deleted Saved/Project sources from search before index cleanup. No new migration is needed for this pass. These are repository/schema findings plus mocked/static tests, not proof that the migrations are installed correctly in your live Supabase project. Run the two-user checklist below against a test project.

Account revisions invalidate pending local reads/writes and queued work; UI publication is guarded. Auth restoration cannot overwrite a newer auth event. Guest data is imported only through explicit consent and remains separate. Passwords go only to Supabase Auth, are not manually stored/logged, and the form clears them after submit/close/sign-out. Supabase tokens intentionally persist in trusted extension storage; this does not protect against a compromised OS account or DevTools operator.

### API keys, BYOK, URLs, and prompts

Generation/search/service-role keys remain server-only. Health returns a whitelist of model/status metadata, not credentials. Provider preferences contain model choices only; no provider credential storage path is implemented in Chrome storage. The generated-output scan checks actual configured secret values in memory and prints no values. `.env` and `.env.example` were not edited; the `.env` ignore rule is present. This workspace has no available Git repository, so tracked-file status was not independently verifiable here.

BYOK is **not production-ready**: Step 16 defines interfaces only; there is no authenticated encrypted credential vault. Cloud BYOK must remain disabled. No new npm package was added.

Compatible endpoints use public HTTPS with checked connection-time DNS; redirects are rejected and responses bounded. Ollama is limited to explicit loopback hostnames/IPs with a root URL and an operator-selected port. Retailer actions/alerts reject dangerous schemes, URL credentials, local/private targets, and known redirect wrappers. Historical Saved/Memory links accept only HTTP(S). AI output cannot invoke an external URL or action on its own.

YouTube, Article, X, Product, Ask, Apply, and Memory prompts use separate system instructions and serialized input data. Embedded source/project/history instructions are explicitly untrusted. Keys and permissions are not passed as prompt data; provider routing is chosen by server code. Prompt injection can still mislead generated content, so model output is never authorization. Existing structured response validation and grounded timestamps/references remain intact. Compare/Alternatives/tracking decisions remain deterministic.

### CSP, dependencies, and build

MV3 CSP remains `script-src 'self'; object-src 'self'`, with no unsafe-eval, remotely executable scripts, externally_connectable, or web_accessible_resources. Both output directories were regenerated. Manifest-referenced files are present; no `.env`, source maps, configured keys, or key-shaped values were found in the generated bundles. External network services supply data only.

`npm audit --json`: **0 vulnerabilities** across production/development/optional dependencies. No advisory classification or dependency upgrade was needed; no major upgrades were performed.

## Files added

- `server/ai/providers/publicEndpoint.ts` — checked DNS/HTTPS transport for compatible endpoints.
- `src/security/fetch.ts` — redirect-rejecting Supabase transport.
- `tests/credential-scan.mjs` — repeatable, value-safe generated credential/build scan.
- `SECURITY_AUDIT.md` — this report.

## Files changed

| Area | Files |
| --- | --- |
| Server boundary | `server/index.ts` |
| Providers/logging | `server/ai/registry.ts`, `server/ai/providers/http.ts`, `server/ai/providers/chat.ts`, `server/providers/gemini.ts`, `server/debug.ts` |
| Server Supabase/tracking | `server/memory/auth.ts`, `server/shopping/tracking/auth.ts`, `server/shopping/tracking/routes.ts`, `server/shopping/tracking/scheduler.ts` |
| Account scope/storage | `src/cloud/scope.ts`, `src/cloud/auth.ts`, `src/cloud/client.ts`, `src/cloud/useCloud.ts`, `src/cloud/sync.ts`, `src/cloud/migration.ts`, `src/cloud/tombstones.ts`, `src/cloud/appliedQueue.ts` |
| Saved/Projects | `src/saved/storage.ts`, `src/saved/useSavedInsights.ts`, `src/projects/storage.ts`, `src/projects/useProjects.ts`, `src/projects/relations.ts` |
| Account-scoped transient state | `src/App.tsx`, `src/hooks/useAskAristotle.ts`, `src/ask/conversation.ts`, `src/apply/useApplyToContext.ts`, `src/hooks/usePriceTracking.ts`, `src/components/MemoryView.tsx` |
| Local clients | `src/ai/client.ts`, `src/article/client.ts`, `src/x/client.ts`, `src/ask/client.ts`, `src/apply/client.ts`, `src/memory/client.ts`, `src/shopping/client.ts`, `src/shopping/comparison/client.ts`, `src/shopping/recommendations/client.ts`, `src/shopping/tracking/client.ts`, `src/components/AISettings.tsx` |
| Extraction | `src/content/extractPageContent.ts` |
| Validation/docs | `tests/security.test.mjs`, `tests/ai-gateway.test.mjs`, `tests/server-smoke.mjs`, `package.json`, `SECURITY.md`, `AI_PROVIDERS.md` |

`dist/` and `server-dist/` regenerated. No manifest permissions, local environment, schema, storage key, API path, branding, layout, model ID, or default provider changed.

## Validation results

- TypeScript checks: passed; final build also runs `tsc --noEmit`.
- Unit/regression suite: **171 passed, 0 failed**, with all existing tests retained.
- Server smoke tests: startup/env validation, health redaction, Origin/CORS/request validation, 8 MB limit, and provider selection; malformed-target survival added.
- Production builds: extension and server generated successfully.
- Credential/build scan: 9 generated files, no configured secrets/key patterns/environment files/source maps/remote HTML scripts; CSP and manifest assets checked.
- Dependency audit: 0 vulnerabilities.

## Remaining debt and manual security checklist

1. Reload the existing Aristotle installation from `chrome://extensions` and refresh existing tabs. Verify YouTube SPA captions, long-video analysis, article/X/product extraction, Ask/Apply, and opted-in tracking still work. Restart the local server to run the rebuilt code.
2. Inspect the extension manifest and console: packaged scripts only, no new permissions, no repeated invalid-context errors after extension reload. Sending unknown/wrong-context runtime messages should cause no action.
3. Confirm local POST requests with no Origin or an unrelated Origin return 403, correct extension requests reach payload validation, and the server listens only on loopback. A native local process can forge Origin/Host: local OS/process isolation is still required; this is not a production authenticated API.
4. In a disposable Supabase project, apply all existing migrations including Memory visibility. As user A, create project/source/insight/Memory/tracking rows. As B, attempt SELECT/UPDATE/DELETE of A's IDs, INSERT rows with A's user_id, and cross-user relation INSERTs. Expect no A rows, no mutation, and RLS/FK rejection. Also check anonymous access. This requires real deployment testing; it was not run against your live data.
5. Switch A→B (and A→B→A) while Save, Project edits, import, Memory search, Apply, and tracking requests are pending. A's results must not appear in B's views or storage. Sign out and restart Chrome; restore only the active account's data. Verify expired-session errors and password clearing.
6. Delete a saved item, sync, and search Memory before the next indexing pass. It should be absent; index cleanup should remove the stale row. Only explicitly Saved/Project/Apply data should enter Memory.
7. Try script/data/file source and retailer links through test fixtures. They must not open. Test compatible endpoints resolving to private addresses or returning redirects; they must fail without forwarding a key. Verify the intended loopback Ollama service still works. Endpoints themselves remain administrator-selected and must be trusted with the submitted source content.
8. Test an opted-in product alert and confirm tracking contains only public product facts/conditions, with no checkout, payment, address, cookies, or order history.
9. Keep production BYOK disabled until a real encrypted vault/authenticated backend exists. Provider responses and prompt injection remain untrusted even after schema validation. Logs contain bounded diagnostics and should not be enabled unnecessarily on shared machines.
10. Run `npm run security:scan` after future builds and `npm audit` after dependency changes. Previously shared live credentials should be rotated at their providers; this audit does not revoke keys or change `.env`.

Live Chrome behavior and deployed Supabase RLS were not independently exercised in this pass. No Step 19 work was started.
