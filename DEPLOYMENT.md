# Aristotle production deployment

This is the canonical Step 19 full-product deployment checklist. Step 21's [backend deployment boundary](docs/PRODUCTION-BACKEND.md) adds a safe health-only production mode while Supabase is absent; its API routes remain unavailable until verified Auth is configured. Preparation does not create a cloud service, change your local `.env`, apply database migrations, or publish the extension. Example domains and credentials below are placeholders.

## Architecture and hosting contract

Use an always-on Node service behind an HTTPS reverse proxy, plus Supabase Auth/Postgres and server-side AI/search providers. The extension communicates with the configured HTTPS backend and directly with Supabase using its public key and user session. All `/api/*` calls in production require the exact configured Chrome extension Origin and a Supabase access token verified with `auth.getUser`. Origin alone is not authentication. Identity comes from the verified token, never a body user ID. Existing user-bound RLS clients remain isolated; the stateless verification client, readiness client and scheduler service client are reused.

Start with **one service replica** and no scale-to-zero/sleep. Request budgets, video progress and analysis caches are process-local. The database scheduler lease protects rolling deployment overlap but does not make the gateway/cache/rate limiter a distributed system. Before horizontal scaling, add shared account budgets, job state or sticky request routing and coordinate manual price checks across replicas.

Runtime: Node **22.12+**, with **Node 24 LTS** used by `.nvmrc`, Docker and local validation; CI covers Node 22 and 24. No new npm dependency is needed. Keep extension and backend at the same reviewed package/manifest version (`0.1.0` currently); increment `0.1.x` for fixes and `0.2.0` for a compatible beta milestone. Do not label this 1.0 prematurely.

Hosting must provide:

- HTTPS certificate and public DNS; forwarding to the private container/service HTTP port.
- `PORT` injection, restart supervision, continuous outbound DNS/HTTPS to Supabase, configured AI APIs and SerpApi.
- A **960-second or longer upstream response timeout**, 8,000,000-byte body cap, 30-second header timeout, and edge limits for unauthenticated traffic/auth checks/health probes. Do not put this behind a platform with a fixed 30–60-second request limit.
- Only the HTTPS proxy may reach the application's public bind. Ignore untrusted forwarded identity headers; the server does not use them for authentication.
- One active scheduler process, stable compute while users' computers are off, secret injection, stdout log retention and monitoring. Persistent local disk is not required in production.

No vendor-specific API, public scheduler route, queue platform, analytics tracker or credential vault is introduced. Production BYOK remains disabled.

## Development and production configuration

Development: `npm run build` produces `dist`; backend defaults to `http://127.0.0.1:8765`. `npm run server:start` reads the ignored `.env`, binds **127.0.0.1**, and retains exact Host and Origin checks, optional cloud configuration and local guest tracking files.

Production: `npm run build:production` produces `dist-production`; an explicit public HTTPS `VITE_ATREUS_BACKEND_URL` and public Supabase configuration are required for the extension build. The build forces its production environment; it cannot silently fall back to localhost. The server uses `NODE_ENV=production`, binds **0.0.0.0**, respects `PORT`, ignores workstation `.env` files and disables debug logging. It can start without Supabase for health-only deployment, but **all paid `/api/*` routes fail closed** until Supabase Auth is configured. Inject values with the host's secret/config manager.

### Exact server environment variables

| Variable | Requirement |
|---|---|
| `NODE_ENV=production` | Required on host; selects cloud guards and binding |
| `PORT` | Required host-assigned production port, integer 1–65535; development defaults to `8765` |
| `ATREUS_EXTENSION_ID` | Required, exact production/store extension ID, 32 letters a–p |
| `ATREUS_AI_PROVIDER` | Required configured generation provider ID |
| `ATREUS_AI_MODEL` | Required exact model ID already supported/configured for that provider |
| `VITE_SUPABASE_URL` | HTTPS Supabase project URL; optional only for health-only backend startup, required with Auth/API routes and production extension build |
| `VITE_SUPABASE_ANON_KEY` | Matching **public** anon/publishable key; configure together with URL, never service-role/secret key |
| Selected provider's key | Required for the chosen key-based provider; see table below |
| `ATREUS_SCHEDULER_ENABLED` | Hosted default `false`; set `true` only after service role, SerpApi, lease migration and always-on execution are verified |
| `SUPABASE_SERVICE_ROLE_KEY` | Required with hosted scheduler; private server-only secret |
| `SERPAPI_API_KEY` | Required with scheduler and for Compare/Alternatives/manual tracking |
| `ATREUS_SCHEDULER_INTERVAL_MS` | Default `300000`; 60000–3600000; each tick checks at most 10 due products |
| `ATREUS_DEBUG=false` | Required policy; startup rejects `true` in production |
| `GEMINI_API_KEY` | Also required for Semantic Memory embeddings even if generation uses another provider |
| `ATREUS_EMBEDDING_PROVIDER=gemini` | Optional explicit current embedding provider |
| `ATREUS_EMBEDDING_MODEL=gemini-embedding-2` | Optional explicit current embedding model; changing it requires a separate vector migration |
| `ATREUS_VIDEO_SAFE_INPUT_TOKENS=24000` | Existing safe input budget; bounded by selected model context |
| `ATREUS_VIDEO_CHUNK_TARGET_TOKENS=14000` | Existing larger chunk budget |
| `ATREUS_VIDEO_CHUNK_CONCURRENCY=1` | Recommended for free-tier providers; existing maximum 2 |

Configured additional providers coexist with the default:

| Provider ID | Private key | Additional model variable | Optional/required endpoint |
|---|---|---|---|
| `gemini` | `GEMINI_API_KEY` | `ATREUS_GEMINI_MODEL` | Official endpoint in adapter |
| `openai` | `OPENAI_API_KEY` | `ATREUS_OPENAI_MODEL` | Official endpoint in adapter |
| `anthropic` | `ANTHROPIC_API_KEY` | `ATREUS_ANTHROPIC_MODEL` | Official endpoint in adapter |
| `xai` | `XAI_API_KEY` | `ATREUS_XAI_MODEL` | Official endpoint in adapter |
| `mistral` | `MISTRAL_API_KEY` | `ATREUS_MISTRAL_MODEL` | Official endpoint in adapter |
| `groq` | `GROQ_API_KEY` | `ATREUS_GROQ_MODEL` | Official endpoint in adapter |
| `openai_compatible` | `ATREUS_OPENAI_COMPATIBLE_API_KEY` if endpoint requires it | `ATREUS_OPENAI_COMPATIBLE_MODEL` | Required `ATREUS_OPENAI_COMPATIBLE_BASE_URL`, public HTTPS only with connection-time DNS protection |
| `ollama` | None | `ATREUS_OLLAMA_MODEL` | **Local companion only:** `ATREUS_OLLAMA_BASE_URL`, optional `ATREUS_OLLAMA_CONTEXT_TOKENS` |

Only selected/configured key-based providers need keys. Task-specific choices and fallback behavior remain in the existing AI settings/preferences (`tasks`, `default`, `fallbackEnabled`); no new task override env variables. Legacy `ATREUS_*` names are intentional compatibility identifiers.

### Public production extension build values

Use shell environment variables or the ignored `.env.production.local`. This file contains only public configuration:

```dotenv
VITE_ATREUS_BACKEND_URL=https://api.example.com
VITE_SUPABASE_URL=https://project.example.com
VITE_SUPABASE_ANON_KEY=public-anon-or-publishable-key-placeholder
```

Replace example domains with your actual provisioned endpoints. Never prepend `VITE_` to a provider key or service-role key. The build rejects private variable names, `sb_secret_` keys and service-role JWTs under the public key name. Only the four allowlisted public configuration names (including build-controlled `VITE_ATREUS_ENVIRONMENT`) are available to extension code. Source maps are disabled for all shipped bundles. The server image contains only the bundled backend; secrets are injected at runtime, never Docker build arguments.

Example hosted configuration (placeholders only):

```dotenv
NODE_ENV=production
PORT=8765
ATREUS_EXTENSION_ID=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
ATREUS_AI_PROVIDER=gemini
ATREUS_AI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=provider-key-placeholder
VITE_SUPABASE_URL=https://project.example.com
VITE_SUPABASE_ANON_KEY=public-key-placeholder
SUPABASE_SERVICE_ROLE_KEY=private-service-role-placeholder
SERPAPI_API_KEY=private-search-key-placeholder
ATREUS_DEBUG=false
ATREUS_SCHEDULER_ENABLED=true
ATREUS_SCHEDULER_INTERVAL_MS=300000
```

Do not copy your workstation's unpacked extension ID into production unless that is the exact extension build you are testing. Configure the store-assigned ID for release. One deployment accepts one exact extension ID; use a separate staging deployment for another ID rather than broadening CORS. No wildcard CORS, website Origin or cookie authentication.

## Supabase: canonical migration and production checklist

Provision a separate production project. Configure Auth/email delivery and sign-up controls for your intended users. Enable the necessary Postgres vector extension through the existing migrations. Apply **only unapplied migrations**, in this exact order:

1. `20260928000000_initial_cloud.sql`
2. `20260928000001_semantic_memory.sql`
3. `20260928000002_x_sources.sql`
4. `20260928000003_product_sources.sql`
5. `20260929000004_price_tracking.sql`
6. `20260930000005_memory_visibility.sql`
7. `20260930000006_scheduler_lease.sql`

Use the Supabase migration workflow (`supabase link --project-ref YOUR_PROJECT_REF`, review `supabase db push --dry-run`, then `supabase db push`) or apply reviewed SQL in the dashboard in the same order. Do not replay historical migrations on a live database. See [Supabase migration documentation](https://supabase.com/docs/guides/deployment/database-migrations).

Verify RLS on all 11 user tables: `profiles`, `projects`, `sources`, `saved_insights`, `project_insights`, `applied_results`, `memory_items`, `tracked_products`, `price_snapshots`, `price_alerts`, `alert_events`. Existing owner `USING`/`WITH CHECK` policies and composite ownership foreign keys remain unchanged. `tracking_scheduler_lease` also has RLS, no anon/authenticated policy, and service-role-only privileges. Scheduler RPCs revoke execution from public/anon/authenticated, verify `auth.role()`, and expose no customer data.

Before release, test two real disposable accounts: neither can read/write/delete the other's records or search their Memory; signed-out users cannot enumerate anything. Verify service role never appears in extension config, storage, health or packaged artifacts. A service role bypasses normal RLS and belongs **only** in the hosted scheduler's trusted process. See [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [server verification using getUser](https://supabase.com/docs/reference/javascript/auth-getuser).

Saved Insight writes/sync remain independent of embedding success. Existing index requests run asynchronously from UI saves, retain their batch cap and can be retried by subsequent sync/index attempts. Index failure does not delete the saved source. Monitor remaining indexing work; do not promise an autonomous indexing queue when Chrome is offline.

## Scheduler and alerts

When explicitly enabled, the hosted process runs an internal scheduler immediately on startup and every five minutes by default. It queries up to 10 due enabled products, searches through SerpApi, stores valid matched/currency-compatible snapshots, evaluates existing rules and records alert events in Supabase. Individual products retain their existing six-hour cadence. Unmatched/out-of-stock/provider failures update status rather than creating fabricated prices.

Server Supabase calls reject redirects and have a 10-second request bound. Worker database calls inherit the active run's cancellation signal. Stateless Auth/readiness clients are reused; user-bound RLS clients intentionally remain separate to prevent session headers crossing accounts. Development's default scheduler interval remains one hour unless explicitly overridden.

Production ignores guest file tracking and does not run guest jobs. Cloud tracking requires sign-in. Existing Chrome `/api/tracking/due` calls are authenticated but do not launch an additional hosted batch; the internal scheduler owns due execution. Manual checks remain authenticated and account limited. There is no platform/public `run-all` endpoint.

In-process run guards prevent concurrent ticks; a service-role-only database lease additionally coordinates rolling deployment overlap. The lease expires after 180 seconds and runs use a 120-second deadline. A holder token prevents an expired worker releasing a newer holder's lease. Shutdown stops timers and aborts the active scheduler. Do not run overlapping replicas as normal operation: request caches/budgets and manual product operations are still local to a replica.

With Chrome closed, price checks and alert-event creation continue on the host. Chrome notifications are delivered on existing extension reconnection/panel readiness or the next background alarm; pending events are acknowledged only after delivery. This is deferred notification delivery, not real-time offline browser push. No email/SMS service is added. If the host sleeps or scheduling is explicitly disabled, checks cannot continue; monitor this condition.

## Long videos, cancellation and limits

Video duration is not HTTP processing duration. Normal fitting transcripts keep a single analysis call; long transcripts use existing timestamp-preserving sections, bounded chunk concurrency, validated merge and session caches. Budget defaults remain 24000 input tokens/14000 target chunk tokens/concurrency 1. Do not increase concurrency to defeat free-tier quotas.

The extension video request deadline remains **900 seconds**. The server's operation cancellation is **880 seconds**, header receipt **30 seconds**, body receipt **900 seconds**, and socket idle timeout **960 seconds**. Configure the proxy to allow at least 960 seconds. Client disconnection aborts active generation; changing source/cancelling retains existing client cancellation. Gemini attempts still have 60-second timeouts, a 240-second generation deadline, bounded 429 retries, Retry-After handling and at most 90 seconds total retry wait. Gateway fallback does not retry uncertain network/timeout failures after possible generation.

One- to two-hour videos can therefore use the current synchronous pipeline on a suitable long-lived host. Requests exceeding the explicit deadline fail with normalized timeout messages; do not claim unlimited duration. Test a representative 1–2 hour transcript against your real host/proxy/provider before release. If real workloads consistently exceed this budget, an asynchronous job store/polling design is separate necessary work; do not deploy to short-timeout serverless and assume these limits will disappear.

The Node server still enforces **8,000,000 bytes** before JSON parsing; configure the proxy to enforce the same cap. Expensive production API calls share a per-verified-account budget of **20 starts/minute** and **2 concurrent responses**, with `429` and `Retry-After: 60`. AI generation, Memory, comparisons/recommendations and manual/due/create tracking are covered. Advisory progress and non-search tracking reads/acknowledgements do not consume that AI budget. The limiter caps retained accounts at 10000 and expires inactive windows. Add conservative IP/route limits at the edge for auth checks, health and abuse; never derive account identity from an IP header. Public signup abuse/provider spending quotas still require operator controls.

## Build, validation and deployment commands

From the project directory, using Node 24 (or 22.12+):

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run server:smoke
npm run server:smoke:production
npm run security:scan
# Set the public production build variables first.
npm run build:production
npm run security:scan:production
npm audit --audit-level=low
```

Backend source deployment: build using `npm ci` then `npm run server:build`; inject production server variables; start with **`npm run server:start`**. Runtime-only containers run **`node server-dist/index.js`**. Optional portable container: **`docker build -t aristotle-backend:0.1.0 .`**, then configure your host to run it with runtime secrets and its assigned port. Never bake `.env` into an image. Container execution on an actual Docker engine and cloud provisioning remain operator steps.

Package only `dist-production` as the production extension; `server-dist`, `.env`, tracking files and docs are not extension assets. Load unpacked for pre-release verification, then use the Chrome store/signed release workflow. Browser builds preserve MV3, existing permissions and local bundled scripts; broad webpage host permissions remain necessary for current source extraction and are not broadened here.

The checked-in GitHub workflow runs dependency installation, type checks, tests, both builds, both smoke modes, both scans and audit on Node 22/24. Placeholder public URLs validate production builds without secrets. It **does not deploy or publish**. Place this project at the CI checkout root (or set the workflow working directory if committing it inside a larger repository); this workspace currently has no Git repository, so CI has not yet run on a remote host.

## Health, logs and monitoring

- `GET /health`: process alive, version, configured generation models/statuses, Memory/database configuration and scheduler enabled status. No credentials, JWTs, environment dump or internal URLs.
- `GET /readiness`: bounded, cached, anon/RLS-respecting empty tracking-table probe; 200 when reachable, 503 when unavailable. Memory availability is configuration status, not an embedding API probe. No paid provider request is made. The service remains responsive to health while dependencies fail.
- Neither endpoint authenticates a browser request from an unexpected Origin; infrastructure probes with no Origin may use them. Readiness cannot prove every migration, scheduler grant, provider quota or outbound API works: perform the release checks above.

Production JSON logs include request ID, recognized route, status, latency and normalized error category; gateway events include actual task/provider/model and duration. Scheduler events include checked counts/failure categories, and failed individual price checks emit a category. They omit user IDs, authorization, request bodies, full transcripts, prompts and project contents. Unknown paths are logged as `unknown`. Error responses retain existing codes but use fixed public messages with no raw provider diagnostics/stacks/paths. Detailed development logging remains available locally only. Keep log retention short and access restricted; no user analytics are added.

Monitor HTTPS health/readiness, 5xx/429 rates and latency, provider failure categories, `scheduler_failed`, absence of expected scheduler completion events, and `tracking_check_failed`. Set alerts for uptime loss, stuck due backlog and provider spending/quota exhaustion. Monitor Supabase backup status, storage and embedding backlog. Proxy logs must redact Authorization and avoid request-body recording.

## Backups and rollback

Before real customer use, choose and verify Supabase backup retention/PITR appropriate to your plan, document recovery objectives, and perform a disposable restore drill. Confirm database backups' scope and separately cover any Storage objects if later used; do not assume every project plan has the same backup policy. See [Supabase backups](https://supabase.com/docs/guides/platform/backups). No custom backup infrastructure is added.

Keep a known-good versioned backend image/bundle and prior signed/store extension package. Roll the backend back to that artifact while preserving production secret injection, and publish the previous compatible extension through the store release workflow. Keep backward-compatible/additive migrations. **Do not casually reverse database migrations containing user data**; review forward fixes and use tested backups only for an intentional recovery. Preserve the scheduler lease migration when rolling the application back.

## First production release checklist

1. Provision always-on single-replica Node 24 hosting, public DNS/HTTPS and protected upstream port; confirm the 960-second proxy budget, 8,000,000-byte cap and edge rate controls.
2. Provision Supabase production Auth/database; review/apply seven migrations above; verify RLS, scheduler RPC grants and two-account isolation.
3. Confirm backup retention/recovery and log access/retention.
4. Obtain the production extension ID and configure its exact `ATREUS_EXTENSION_ID`; keep development ID on development backend only.
5. Inject the selected generation key/model, public Supabase configuration, Gemini embedding key, SerpApi and private service role through hosting secrets. Leave debug false; never send service role to the build.
6. Run all release checks; build backend/container and production extension with actual public URLs; scan final artifacts again. Archive versioned artifacts.
7. Deploy backend; verify `/health` and `/readiness`, no-Origin API 403, correct-Origin/no-session API 401, valid signed-in operation, normalized errors and account 429 behavior.
8. Check startup scheduler logs and real due-product snapshots/alert events; close Chrome and confirm hosted checks continue; reopen and verify deferred notifications.
9. Load the production build with its configured ID; test videos (including a representative long video), Article/X/Product, Ask, Saved/Projects/Apply/Memory, Compare/Alternatives/manual Tracking and source changes.
10. If Local AI is supported for testers, run the separate loopback companion with the same Supabase project and extension ID; test explicit Ollama selection and no cloud fallback. Cloud users do not need this companion.
11. Enable uptime/error/provider/scheduler/backlog monitoring; retain rollback artifacts; publish only after manual host/provider and browser validation.

## Troubleshooting

| Symptom | Check |
|---|---|
| Startup exits | Missing/invalid named settings; production `.env` is intentionally ignored; inject host variables |
| 403 | Exact Chrome Origin/extension ID mismatch; APIs reject missing Origin intentionally |
| 401 | Sign-in/expired token; public Supabase config must reference the same project as backend |
| 429 | Account budget/concurrency or upstream quota; honor Retry-After and preserve caches |
| Readiness 503 | Supabase DNS/network/schema/grants; endpoint deliberately omits raw errors |
| AI timeout | Host/proxy budget, upstream timeout/quota, transcript size; no automatic retry of uncertain paid requests |
| No offline checks | Sleeping host, scheduler disabled, missing SerpApi/service role, unapplied lease migration or scheduler failure logs |
| No instant notification with Chrome closed | Expected; pending events deliver after extension reconnects/alarms |
| Local AI offline | Start local companion and Ollama; hosted service cannot reach user localhost |
| Production build rejected | Missing HTTPS/public Supabase configuration or accidental private VITE variable |

## Deployment assumption audit

| Occurrence/group | Classification and disposition |
|---|---|
| AI, Article, X, Ask, Apply, Memory, Shopping, comparison, recommendations, tracking clients and AI settings formerly at `127.0.0.1:8765` | Needed production configuration; replaced with central configuration/transport |
| `src/config/backendConfig.ts` loopback constant | Intentional development default and explicit local companion; retained |
| `server/index.ts` port/bind/Host checks | Environment-aware; dev loopback check preserved, production private upstream public bind behind proxy |
| `.env` loading | Development-only; production runtime injection, no workstation-file loading |
| `.atreus-tracking.json` / temp files | Local guest development state only; no production guest API/scheduler writes |
| AI registry, provider endpoint protections and retailer URL filters rejecting localhost/private addresses | Security rules, retained; not backend URLs |
| Ollama loopback URL and `/api/tags` probe | Intentional local AI; rejected in hosted configuration; existing settings merge only locally available Ollama models |
| Smoke test loopback addresses/random ports and test fixtures | Intentional tests, retained; tests now use PORT rather than editing bundle text |
| README/DEVELOPMENT local commands and historical Step reports | Local instructions/history, retained; current production instructions centralized here |
| Browser extension IDs, Chrome internal URLs and compatibility storage identifiers | Runtime/product/security identifiers, retained |
| Obsolete duplicated hardcoded client server constants | Removed; no blind replacement of provider/local security URLs |

The architecture sends only data required by the selected feature/provider. It does not upload browsing history, run automatic AI on arbitrary visited pages, enable production BYOK, or introduce third-party analytics.
