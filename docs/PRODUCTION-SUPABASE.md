# Aristotle production Supabase — Step 22 handoff

**Status: SUPABASE PROJECT REQUIRED.** As checked on 2026-10-04, this workspace has no Supabase CLI, authenticated project link, `supabase/config.toml`, `supabase/.temp/project-ref`, or Supabase/Render environment connection. No production project identifier, name, region, API URL, or key was available. **Codex applied no migrations and changed no production data; the remote migration state is unknown.**

The user identified the Render backend as `https://aristotle-api-2hag.onrender.com`. Read-only HTTPS checks returned `/health` **HTTP 200** with `database: unavailable`, `memory: unavailable`, `scheduler: disabled`, and `/readiness` **HTTP 503** with `database: unavailable`, `memory: unavailable`. These are observed states, not an authenticated database test. Step 20J live Chrome QA remains **NOT VERIFIED**.

## Existing architecture and local migration review

The existing extension uses Supabase email/password Auth through `signUp` and `signInWithPassword`, persists sessions in account-scoped Chrome storage, and refreshes through the Supabase client. Production API calls require the exact approved extension Origin plus a bearer token verified by `auth.getUser`; Origin alone is insufficient. User-bound database clients use that token and RLS. The service role is reserved for the trusted scheduler and remains **disabled/unconfigured in this step**.

The eight reviewed migrations must be applied **in this order** to a confirmed dedicated production project; their live application status is unknown:

| Order | Migration | Local review | Production status |
| --- | --- | --- | --- |
| 1 | `20260928000000_initial_cloud.sql` | Profiles, Projects, Sources, Saved Insights, assignments, Applied Results; owner RLS and composite owner FKs | NOT APPLIED BY CODEX / NOT VERIFIED |
| 2 | `20260928000001_semantic_memory.sql` | `extensions.vector`, `memory_items`, 768-dimensional vector, HNSW cosine index, owner policy, `security invoker` search RPC | NOT APPLIED BY CODEX / NOT VERIFIED |
| 3 | `20260928000002_x_sources.sql` | Replaces source-type CHECK constraint to permit X | NOT APPLIED BY CODEX / NOT VERIFIED |
| 4 | `20260928000003_product_sources.sql` | Replaces source-type CHECK constraint to permit products | NOT APPLIED BY CODEX / NOT VERIFIED |
| 5 | `20260929000004_price_tracking.sql` | Tracked products, snapshots, alerts, events; owner RLS and composite owner FKs | NOT APPLIED BY CODEX / NOT VERIFIED |
| 6 | `20260930000005_memory_visibility.sql` | Replaces search RPC to exclude soft-deleted sources and invalid Project scope | NOT APPLIED BY CODEX / NOT VERIFIED |
| 7 | `20260930000006_scheduler_lease.sql` | RLS-protected service-only lease and two `security definer` RPCs with explicit role checks and grants | NOT APPLIED BY CODEX / NOT VERIFIED |
| 8 | `20261004000007_readiness_probe.sql` | Anon-executable, invoker-based `SELECT true` RPC for the server's three-second database probe; no user-table grants | NOT APPLIED BY CODEX / NOT VERIFIED |

The two source-type migrations intentionally **drop and replace a CHECK constraint**; they do not drop tables or user records. Migration 7 uses `security definer`; its functions set a bounded search path, check `auth.role() = 'service_role'`, revoke public/anon/authenticated execution, and grant execution only to service role. The Memory search function is `security invoker`, has explicit `auth.uid()` owner filtering, and grants execution only to authenticated. These are static SQL findings, **not** live RLS or grant verification. Do not edit an already-applied migration's history; use a reviewed forward migration for later fixes.

The server embedding adapter requests **768** values from the configured `gemini-embedding-2` model; the migration declares `extensions.vector(768)` and the search RPC accepts the same dimension. Live model availability, embedding generation, vector storage and retrieval are **NOT VERIFIED**. Memory insertion/indexing and search use account-token/RLS clients, not the service role.

## Boundaries and required production verification

| Area | Current result | Required check after connection |
| --- | --- | --- |
| Production project and pgvector | NOT CONFIGURED / NOT VERIFIED | Record project reference and region; confirm extension and all seven migrations |
| Schema, grants and RLS | STATIC REVIEW ONLY | Inspect actual tables, RLS flags, policies, function grants and `search_path` after migration |
| Cross-account isolation | NOT VERIFIED | Use two disposable users; test SELECT/INSERT/UPDATE/DELETE boundaries for Project, Saved Insight and Memory; verify no cross-user search result |
| Auth | NOT VERIFIED | Disposable email/password signup/signin, session restore/refresh/signout; no login loop |
| Backend Auth and CORS | NOT VERIFIED WITH REAL TOKEN | Approved Origin + valid token allowed; missing/invalid token rejected; unknown Origin rejected even with valid token |
| Project, Saved, Applied sync | NOT VERIFIED | Disposable create/reload/reconcile/delete checks with preserved source references; no destructive local import |
| Memory | NOT VERIFIED | Synthetic Saved Insight → index → related semantic query, Project filter and owner isolation; clean up test data safely |
| Render environment | NOT CONFIGURED BY CODEX | Add exact public URL/key names in Render; keep scheduler `false`; redeploy and record revision |
| Production extension | NOT BUILT WITH REAL SUPABASE VALUES | Build `dist-production` using real public values and the existing Render backend URL; scan output |
| Cross-device behavior | LIVE CROSS-DEVICE QA NOT VERIFIED | Sign in on two test profiles/devices and compare Projects, Saved Insights and Memory |

**Local-only data:** Recent Sessions use `chrome.storage.local` and are not in cloud sync. Temporary highlighted Context Tray selections live in the current React session; only two Context inclusion preferences persist locally. This is verified from code, not by live Chrome testing.

## Exact environment contract

Set these **public** values only when the project is confirmed:

- Render server: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` together. Despite the compatibility `VITE_` names, the backend reads them at runtime. The key must be public/anon/publishable, never service-role or `sb_secret_`.
- Production extension build: the same public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, plus `VITE_ATREUS_BACKEND_URL=https://aristotle-api-2hag.onrender.com`.
- Keep `ATREUS_SCHEDULER_ENABLED=false` in Render. Do **not** add `SUPABASE_SERVICE_ROLE_KEY` for ordinary Auth, sync or Memory requests. The already-selected Gemini provider key stays server-side; Memory additionally requires the existing `ATREUS_EMBEDDING_PROVIDER`/`ATREUS_EMBEDDING_MODEL` configuration and a working embedding quota.

Never place service-role keys, database passwords, management tokens, Gemini keys or SerpApi keys in a `VITE_` client build, GitHub, docs, logs, or chat. No secret values are recorded here.

## Safe migration and recovery sequence

1. Create or identify a **dedicated Aristotle production Supabase project** (the Free plan may be used if its actual capabilities and limits fit). Connect an authenticated Supabase CLI/session to this workspace and confirm the project reference before any write. Do not paste management credentials into chat.
2. Review `supabase/migrations/` against the project's migration history. Run a dry run, then apply only unapplied migrations **in chronological order**. Stop on the first failure; never skip ahead. Record each applied migration and timestamp in this document.
3. Verify actual schema, `extensions.vector`, `vector(768)`, indexes, RLS, grants and RPC definitions. Run disposable two-account negative tests before any beta use.
4. Configure Auth/email policy for private beta and verify sign-up, sign-in, restore, refresh and sign-out. Put the public project URL/key into Render, keep scheduler false, then redeploy safely. `/readiness` must return 200 **only if its live bounded database probe passes**; `/health` reports configuration and must not be treated as proof of database access.
5. Build the production extension with real public values and run the credential scan. Verify synthetic API Ask, Memory index/search, Project/Saved/Apply sync and CORS with disposable accounts. Do not send personal Gmail/page content.
6. Keep existing migrations as history. For a production fault, stop affected writes/scheduler, deploy a forward-safe repair and use a tested backup/restore procedure if necessary. Do not delete production rows or blindly reverse migrations. Verify the actual Supabase plan's backup/restore capabilities before private beta.

**Scheduler activation blocker:** complete the production project/migrations (including lease), live RLS and two-account checks, hosted service-role and SerpApi configuration, and a verified always-on worker. Scheduler activation belongs to a later step; it remains disabled here.

**Required manual action:** create or identify the dedicated Supabase project, authenticate/connect Supabase CLI (or another authorized project connection) in this environment, and provide the **non-secret project reference/region**. Configure public URL/key in Render and extension build settings through your own secret/configuration UI when ready. Once the connection exists, resume Step 22 for migration and live verification. Do not send secret keys or database passwords in chat.
