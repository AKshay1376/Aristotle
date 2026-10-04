# Step 19 completion report

Step 21 later added a fail-closed, health-only production server mode without Supabase and made hosted scheduling opt-in. See [docs/PRODUCTION-BACKEND.md](docs/PRODUCTION-BACKEND.md) for the current backend boundary. The statements below record the historical Step 19 state.

Production deployment **preparation** is complete. No live backend was provisioned, no migrations were applied to your Supabase project, and no extension was published. The local `.env` and UI layout were preserved. Step 20 was not started.

## 1. Deployment architecture

Portable always-on Node service behind HTTPS, one replica initially, Supabase Auth/RLS database, server-only generation/search providers and an internal price-tracking worker. A separate loopback companion supports explicit Ollama choices. See [DEPLOYMENT.md](DEPLOYMENT.md) for the canonical hosting contract and deployment assumption audit.

## 2. Files added

- `src/config/backendConfig.ts`
- `src/config/backend.ts`
- `src/ai/backendTransport.ts`
- `server/runtime.ts`
- `server/production.ts`
- `server/databaseTransport.ts`
- `server/shopping/tracking/lease.ts`
- `supabase/migrations/20260930000006_scheduler_lease.sql`
- `tests/production.test.mjs`
- `tests/production-smoke.mjs`
- `Dockerfile`
- `.dockerignore`
- `.nvmrc`
- `.github/workflows/ci.yml`
- `DEPLOYMENT.md`
- `STEP19_REPORT.md`

## 3. Files changed

- Clients: `src/ai/client.ts`, `src/article/client.ts`, `src/x/client.ts`, `src/ask/client.ts`, `src/apply/client.ts`, `src/memory/client.ts`, `src/shopping/client.ts`, `src/shopping/comparison/client.ts`, `src/shopping/recommendations/client.ts`, `src/shopping/tracking/client.ts`.
- Existing settings connection only: `src/components/AISettings.tsx`; no layout redesign.
- Server: `server/index.ts`, `server/config.ts`, `server/debug.ts`, `server/analysis.ts`, `server/ai/gateway.ts`, `server/memory/auth.ts`, `server/shopping/tracking/auth.ts`, `server/shopping/tracking/scheduler.ts`, `server/shopping/tracking/routes.ts`, `server/shopping/tracking/tracker.ts`.
- Builds/config: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `vite.content.config.ts`, `vite.server.config.ts`, `.env.example`, `.gitignore`.
- Checks: `tests/server-smoke.mjs`, `tests/credential-scan.mjs`.
- Docs: `README.md`, `DEVELOPMENT.md`, `SECURITY.md`, `DATABASE.md`, `ARCHITECTURE.md`.
- Generated outputs: `dist`, `dist-production`, `server-dist`.

## 4. Node/runtime changes

Engines require Node 22.12+. Server compilation targets Node 22. Node 24 is the Docker/.nvmrc default. Local checks ran using installed **Node 24.19.0**, explicitly invoking npm through that runtime rather than the old Node 20 npm launcher. CI prepares Node 22 and 24 coverage; remote CI has not run in this non-Git workspace. No npm package was added.

## 5. Development vs production

Development retains ignored `.env` loading, loopback binding, local guest tracking, unpacked `dist` and `npm run server:start`. Production uses `NODE_ENV=production`, runtime-injected secrets, host `PORT`, a private upstream `0.0.0.0` listener behind HTTPS, authenticated cloud tracking and a separate `dist-production` build. Debug mode and hosted Ollama configuration fail startup validation.

## 6. Backend URL strategy

One public config parser and transport replace duplicated client URLs. Development defaults to `http://127.0.0.1:8765`; production requires `VITE_ATREUS_BACKEND_URL` using public HTTPS. Explicit Ollama task choices route to the safe local companion and disable cloud fallback. Cloud shopping remains on the hosted backend. Production artifacts generated here use **example domains/public placeholders**, so they must be rebuilt with provisioned public configuration before release.

## 7. Origin and auth security

One exact `chrome-extension://<ATREUS_EXTENSION_ID>` Origin, no wildcard. Production `/api/*` additionally requires server-verified Supabase authentication; identity is derived from `getUser`, not a submitted user ID. Video progress keys are account-scoped. Configuration never relaxes development Host validation. Fixed production messages prevent raw provider/stack/path disclosures. Step 18 redirect/DNS/prompt/storage controls remain in place.

## 8. Supabase requirements

Apply seven migrations in the exact order listed in DEPLOYMENT.md, ending with the new scheduler lease. All 11 customer tables retain owner RLS; the coordination table also enables RLS and permits only service-role access. Historical migrations were not edited. Live migration execution, grants, two-account isolation, Auth/email setup and backup verification remain manual.

## 9. Scheduler deployment

Always-on internal worker starts immediately and checks every five minutes in production; at most ten due products per batch, 120-second run bound, existing six-hour product cadence. In-process guards plus a 180-second service-role database lease protect overlapping scheduled runs. Database fetches have ten-second bounds and inherit worker cancellation. No unauthenticated run-all endpoint exists. Production Chrome due requests defer to the worker; manual checks remain account limited.

## 10. Alerts with Chrome closed

Hosted snapshots, rule evaluation and alert-event storage continue while computers are off. Existing Chrome notifications deliver pending events after extension reconnection/panel readiness or an alarm. No email/SMS/push provider was added. An always-on host is essential.

## 11. Secret management

Provider keys, SerpApi and `SUPABASE_SERVICE_ROLE_KEY` belong only in runtime backend secrets. Public Supabase URL/anon key and backend URL belong in the extension build. Builds reject private VITE names and private Supabase keys under the public key name. Scans check both process-supplied and local configured credentials in memory, without printing them. Real `.env` values were not modified or displayed. BYOK remains disabled.

## 12. Long-video handling

Existing transcript extraction, timestamped chunking/merge, provider retries and caching remain intact. Client video deadline 900 seconds; server operation bound 880 seconds; socket/proxy contract at least 960 seconds. Chunk concurrency remains 1 by default, maximum 2. No async job platform was added because the portable service can support existing synchronous work within this budget. A real representative 1–2 hour video/proxy/provider validation is a release gate.

## 13. Rate limits

Expensive calls share per-verified-account 20 starts/minute and two active responses. Limit state is bounded; `429` includes `Retry-After: 60`. Progress polling and ordinary tracking reads/acknowledgements are exempt. Edge limits for unauthenticated traffic, signup abuse and provider spending caps are operator requirements. One service replica is the initial supported operating model.

## 14. Logging/monitoring

Production JSON request/provider/scheduler logs include request ID, recognized route, status, latency, task/provider/model and error category where relevant. No Authorization, transcripts, project contents or user analytics are logged. Health/readiness expose sanitized configuration/dependency status. Monitor uptime, failures/429s/latency, scheduler activity, due backlog, price errors, embedding backlog and backups.

## 15. CI/release

GitHub workflow checks Node 22/24, `npm ci`, TypeScript, tests, both builds, both smoke modes, both credential scans and audit. It uses only placeholder public build configuration, read-only repository permissions and no persisted checkout credentials. It does not publish/deploy. Official action patterns were checked against [setup-node](https://github.com/actions/setup-node) and [checkout](https://github.com/actions/checkout).

## 16. Commands

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run server:smoke
npm run server:smoke:production
npm run security:scan
# Supply your public production build variables.
npm run build:production
npm run security:scan:production
npm audit --audit-level=low
```

Source backend: `npm run server:build`, inject production variables, then **`npm run server:start`**. Optional image: **`docker build -t aristotle-backend:0.1.0 .`**; runtime command **`node server-dist/index.js`**.

## 17. Exact required environment variables

Host: `NODE_ENV`, `ATREUS_EXTENSION_ID`, `ATREUS_AI_PROVIDER`, `ATREUS_AI_MODEL`, selected provider key, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; host may supply `PORT`. For enabled hosted tracking: `SUPABASE_SERVICE_ROLE_KEY`, `SERPAPI_API_KEY`; keep `ATREUS_DEBUG=false`, `ATREUS_SCHEDULER_ENABLED=true`. Memory needs `GEMINI_API_KEY` and the existing embedding configuration. Production extension: `VITE_ATREUS_BACKEND_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; environment mode is controlled by the build. Complete provider key/model/endpoint and optional budget variable tables with placeholder-only examples are in DEPLOYMENT.md.

## 18. Manual cloud setup remaining

Hosting/DNS/TLS/secrets/proxy/body and edge limits, live Supabase migrations/Auth/RLS/grants/backup restore drill, actual provider quotas/models, real long-video smoke, Docker engine execution, remote CI and Chrome/store publication. No real domain was invented, no live cloud state was altered, and these checks are not claimed as completed.

## 19. Results

On Node 24.19.0:

- TypeScript: passed.
- All tests: **182 passed, 0 failed**; previous 171 retained, 11 production tests added.
- Local server smoke: passed for OpenAI and Gemini setup/routing/validation.
- Production server smoke: passed for runtime injection, PORT, exact Origin, verified-session gates, account limits, sanitized health/readiness/errors and structured logs. Auth transport uses a test-only fixture; no real API key/account required.
- Development extension/backend build: passed.
- Production extension/backend build: passed with public placeholder endpoints.
- Both credential/build scans: passed; manifest assets exist, no configured credentials/key patterns/.env/maps/remote HTML scripts shipped.
- npm audit: **0 vulnerabilities**.
- Git ignore rules verified by scan; no Git repository exists here to query tracked-file state.
- Live hosting, actual DB migration execution and live browser/cloud/provider tests remain the manual checks above.

## 20. First production deployment checklist

1. Provision always-on single-replica Node 24 hosting, HTTPS and protected upstream; set timeout/body/edge limits.
2. Provision production Supabase/Auth, apply seven reviewed migrations, test owner RLS/RPC grants and backups.
3. Obtain the production extension ID and configure its exact origin.
4. Inject backend secrets/configuration; keep debug off and scheduler on.
5. Run the complete release pipeline; build/scan actual public-URL artifacts; archive known-good versions.
6. Deploy backend; check health/readiness and 403/401/valid-session/429 behavior.
7. Verify due snapshots/events while Chrome is closed, then deferred notifications on reconnect.
8. Load and manually exercise the production extension, including a long video and optional local Ollama companion.
9. Enable uptime/provider/scheduler/price/backlog monitoring; confirm rollback artifacts and backup recovery.
10. Publish only after manual hosting/database/browser gates pass. Preserve data migrations when rolling back the app.

The expanded canonical checklist, exact settings, monitoring/backups/rollback and troubleshooting are in [DEPLOYMENT.md](DEPLOYMENT.md).
