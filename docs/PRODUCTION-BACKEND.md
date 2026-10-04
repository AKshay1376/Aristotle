# Aristotle production backend — Step 21 boundary

**Deployment status: DEPLOYMENT TARGET REQUIRED.** No hosting provider, authenticated deployment CLI, service, region, HTTPS URL or deployed revision is configured in this checkout. No infrastructure was created and no remote health, Gemini or CORS test was run. The repository has a portable Node/Docker deployment design and CI verification but no deploy job. The missing live Chrome checks remain **NOT VERIFIED** in [LIVE-PRE-CLOUD-QA.md](LIVE-PRE-CLOUD-QA.md).

The older full-product checklist is [DEPLOYMENT.md](../DEPLOYMENT.md). This document defines the safe Step 21 interim backend state before Step 22 Supabase migration and RLS work.

## Architecture and runtime

- One Node **22.12+** service (Node 24 in `.nvmrc` and Docker) behind a public HTTPS proxy. The app binds `0.0.0.0:$PORT` in production; development binds `127.0.0.1:8765`. The proxy must not expose the private HTTP listener directly.
- Build with `npm ci && npm run server:build`; start with `NODE_ENV=production npm run server:start`. The start script executes `node server-dist/index.js`, without Vite watch, tsx or nodemon. Docker uses a two-stage Node 24 slim image and a non-root runtime. `.dockerignore` excludes `.env`, tests, local artifacts and development outputs.
- The host needs persistent outbound HTTPS to the configured provider and, when enabled, Supabase/SerpApi; a long-lived process, restart supervision, a TLS certificate, DNS, environment injection and stdout log retention. Use one replica initially. Long-video upstream response timeout should be at least 960 seconds; edge request body limit should be at most 8,000,000 bytes.
- `/health` is public and sanitized. `/readiness` reports dependency availability. Both are rate-limited at the hosting edge; the application does not treat a browser Origin as identity.

## Production modes and fail-closed authentication

| Server configuration | `/health` | `/readiness` | `/api/*` | Scheduler |
| --- | --- | --- | --- | --- |
| Supabase URL/public key absent | 200; `database` and `memory` unavailable | 503 | 503 after exact Origin check; paid provider is never called | Disabled by default |
| URL and public key configured together | 200; configured status only | Live bounded database probe | Exact approved extension Origin **and** Supabase `auth.getUser` token required | Still disabled unless explicitly enabled |
| Hosted scheduler explicitly enabled | 200; scheduler enabled | Dependency probe | Same authenticated API boundary | Requires service role, SerpApi and reviewed lease migration; verify on the real host before claiming operation |

A partial Supabase pair, non-public URL or secret/service-role key in the public-key variable fails startup. The health-only mode allows safe backend provisioning before Step 22; it does **not** deliver production AI to users. Verified Auth is required before Gemini generation through a public API route. This is deliberate: extension Origin/CORS alone can be spoofed by non-browser clients.

The production extension build separately requires an explicit public HTTPS `VITE_ATREUS_BACKEND_URL`, plus public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Build only after those real public values exist. `npm run build` continues to use local `http://127.0.0.1:8765`; a production build never silently falls back to localhost. Explicit local Ollama selection remains a separate local companion path, without cloud fallback.

## Environment variables

Server variables (set through the deployment host, never in the extension or image):

| Variable | Requirement |
| --- | --- |
| `NODE_ENV=production` | Required to select production bind/security behavior |
| `PORT` | Required platform-provided production port, integer 1–65535; development alone defaults to 8765 |
| `ATREUS_EXTENSION_ID` | Exact approved production Chrome extension ID; one 32-character a–p ID |
| `ATREUS_AI_PROVIDER` | Configured generation provider, initially `gemini` if selected |
| `ATREUS_AI_MODEL` | Exact configured model; current project default is `gemini-3.5-flash-lite` |
| `GEMINI_API_KEY` | Required server-side if Gemini is selected; no key in client build |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Optional **together** for health-only startup; required for authenticated API and extension build |
| `ATREUS_SCHEDULER_ENABLED` | Hosted default `false`; opt in only after scheduler dependencies are ready |
| `SUPABASE_SERVICE_ROLE_KEY`, `SERPAPI_API_KEY` | Required only when hosted scheduler is enabled; service role server-only |
| `ATREUS_DEBUG=false` | Production startup rejects `true` |

Other supported providers and task-specific model choices remain in the existing gateway; only configured providers need credentials. See [AI_PROVIDERS.md](../AI_PROVIDERS.md) and [DEPLOYMENT.md](../DEPLOYMENT.md). Ollama is local-only. The `.env` file is ignored by Git, ignored by Docker and not loaded in production. Do not paste keys into chat. Public build variables must contain public values only.

## CORS, request security and errors

- Browser requests accept only `chrome-extension://<ATREUS_EXTENSION_ID>`. Approved preflight uses `POST, OPTIONS` with only `content-type`, `authorization` and `x-atreus-ai-preference`; responses expose `X-Request-ID` for support correlation. Unknown, malformed, wildcard and website origins are rejected. `/health` and `/readiness` can be requested without Origin for host probes.
- Authenticated API calls use a verified Supabase user token. A body user ID, Origin header or forwarded IP is never trusted as account identity. Per-account expensive-call limits are **20 starts/minute and 2 concurrent responses**, with `429`/`Retry-After: 60`. The host still needs separate edge limits for unauthenticated traffic, Auth checks and public health.
- JSON bodies are capped at **8,000,000 bytes**, with request/schema validation, SSRF/redirect controls and safe provider endpoint checks retained. Provider calls have bounded deadlines; Gemini 429 handling respects Retry-After within its bounded budget. Deterministic bad requests are not retried.
- The server uses a per-request ID, sanitized public error codes/messages and production log fields such as route, status, duration, provider/model and error category. It does not log prompts, page/email bodies, tokens, Authorization/cookie headers or keys. No analytics tracker or cross-session user ID is introduced.
- A production hosting proxy should return a controlled 503 when the backend is down. The client’s existing manual Retry behavior remains available; it does not poll aggressively.

## Health, deployment and rollback gates

1. Choose an existing authorized hosting provider/service or connect one. Confirm Node 22+, HTTPS, long request timeout, 8 MB ingress cap, secrets, outbound HTTPS and an always-on single replica. Do not create a paid service silently.
2. Inject `NODE_ENV`, `PORT`, exact extension ID, selected provider/model/key and `ATREUS_DEBUG=false`. If Supabase is not ready, leave **both** public Supabase variables absent and keep the scheduler disabled. The deployed backend will be health-only until Step 22.
3. Deploy the reviewed image/build. Record provider, service, region, timestamp, URL, revision and prior revision. Verify HTTPS `GET /health` (200, sanitized) and `GET /readiness` (503 while database absent). Do not claim Gemini connectivity from health alone.
4. Once Supabase Auth is configured, verify approved-origin preflight, unknown/malformed-origin rejection, missing/invalid bearer rejection, oversized/malformed input, rate limits and one synthetic non-sensitive Gemini generation from a verified disposable account. Record status/request ID, never credentials.
5. Build the production extension with the real public HTTPS backend and public Supabase values. Run TypeScript, all tests, both builds, server smokes, credential scans and audit; then complete live Chrome QA before private beta.
6. For rollback, keep the previous known-good image/revision and deploy it with the same reviewed runtime secrets and public URL. Keep schema changes additive; do not reverse data migrations casually. Disable the scheduler during a problematic rollback if its lease/schema is not ready. Roll the extension back only to a compatible reviewed package.

**Current live results:** Not deployed. Production URL/revision/provider/region, remote health, live Gemini generation, remote CORS/security, scheduler operation and Supabase database are **not verified**. The local smoke tests use synthetic placeholders and a private HTTP listener; they do not prove live HTTPS or real provider connectivity.
