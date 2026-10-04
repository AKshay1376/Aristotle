# Aristotle security model

Aristotle is a Chrome MV3 extension with a loopback development server and a prepared hosted production backend. Step 18 controls remain in place; Step 19 adds production authentication, limits and deployment configuration. See [DEPLOYMENT.md](DEPLOYMENT.md) for the canonical production checklist. Deployed Supabase policies and live Chrome behavior still require verification before distributing the extension.

## Trust boundaries and assets

Packaged extension code, server code, and the authenticated Supabase account context are trusted. Webpages, DOM text, transcripts, X posts, articles, product data, retailer links, user-entered project/prompt text, provider responses and error bodies, and configured compatible/local model responses are untrusted. Protect provider keys, Supabase sessions, Saved Insights, Projects, Memory, tracked products, AI preferences, and browsing-derived context.

Likely attacks include a page attempting to spoof an extension message, a malicious link attempting to launch a privileged URL, prompt instructions embedded in source text, a provider redirect carrying credentials, a local request from another browser origin, cross-account cloud access, or an unsafe configured provider destination.

## Extension permissions

| Permission | Feature/use | Narrowing decision |
| --- | --- | --- |
| `sidePanel` | Native sidebar and toolbar action. | Required by the current interface. |
| `tabs` | Active-tab title/URL/favicon metadata, including unsupported-page classification. | Retained; `tabs.create` alone would not need it, but persistent metadata access does. |
| `scripting` | Source classification, YouTube player state, seek actions, and packaged content-script injection into already-open tabs. | Retained; all injected functions are packaged code. |
| `webRequest` | Completed YouTube caption requests carrying proof tokens. | Listener already narrowed to YouTube timedtext; no blocking/interception permission. |
| `storage` | Saved/Projects/auth/preferences and session caches. | Required; local access restricted to trusted extension contexts. |
| `alarms` | Scheduled opt-in price checks and alert delivery. | Required for MV3 worker scheduling. |
| `notifications` | Opt-in price alerts. | Required for existing alerts. |
| `http://*/*`, `https://*/*` hosts | Generic webpage extraction, supported sites, Supabase, and the loopback server. | Any-webpage extraction currently needs broad scope. Optional per-site grants would require a separate product/permission-flow change. |

`activeTab` is not requested. No current permission was proven unnecessary, so none was removed.

The manifest has no `externally_connectable` or `web_accessible_resources`. Extension pages use packaged scripts only with `script-src 'self'; object-src 'self'`. No `unsafe-eval`, remote executable scripts, or production source maps are shipped. Content scripts return structured data and do not run page text as code. React displays source and AI text without raw HTML rendering.

## Messages, server routes, and origin

The content script accepts extraction requests only from this extension's packaged side panel. The background worker accepts the alert-ready command from that panel. Panel listeners also check the extension sender and current tab. Messages carry no provider keys.

In development the server binds `127.0.0.1:8765` (or the configured `PORT`), checks the exact loopback Host header, and requires `Origin: chrome-extension://<configured ID>` for privileged routes. Production binds a private upstream service interface behind HTTPS and requires the same exact extension Origin plus a Supabase session verified server-side for every `/api/*` request. Account limits protect expensive requests. No-Origin `GET /health` and `/readiness` are allowed for infrastructure diagnostics; a wrong Origin is rejected. Browser CORS has no wildcard. JSON bodies remain capped at 8,000,000 bytes, and each route validates its payload. Production errors use normalized public messages; logs exclude request bodies and credentials.

| Route class | Access |
| --- | --- |
| `GET /health` | PUBLIC SAFE local diagnostic without Origin, or the configured extension Origin. Wrong Origins fail. No credentials returned; provider/model metadata is intentionally visible to local diagnostics. |
| `POST /api/analyze-video`, `/api/analyze-article`, `/api/analyze-x`, `/api/analyze-product` | EXTENSION-ORIGIN RESTRICTED; bounded, schema-validated source data. |
| `POST /api/ask`, `/api/apply` | EXTENSION-ORIGIN RESTRICTED; validated source, history, and project data; no arbitrary tools. |
| `POST /api/compare-product`, `/api/recommend-products` | EXTENSION-ORIGIN RESTRICTED; deterministic shopping pipeline and bounded requests. |
| `GET /api/analyze-video/progress` | EXTENSION-ORIGIN RESTRICTED; validated opaque request ID. |
| `POST /api/memory/index`, `/api/memory/search`, `/api/memory/ask` | AUTHENTICATED / ACCOUNT-SCOPED, also extension-origin restricted; verified Supabase token and owner-scoped queries. |
| `POST /api/tracking/list`, `/create`, `/events`, `/ack`, `/check`, `/toggle`, `/delete`, `/due` | EXTENSION-ORIGIN RESTRICTED for the guest repository; AUTHENTICATED / ACCOUNT-SCOPED when a bearer token is present. Invalid tokens never fall back to guest access. Check Now and scheduled work have throttles. |

`OPTIONS` on supported routes requires the same exact Origin and grants only the known methods/headers. Unknown routes return no action. AI model selection is validated against configured models; there is no credential-management or arbitrary URL-fetch route.

Origin checks protect against ordinary browser CSRF. A separate local process can forge HTTP Origin and Host headers, so loopback access is **not** a strong authentication boundary against other software running under the same OS user. Do not expose this development server on a network interface. Production adds its verified Supabase session boundary to every API route; the route table above describes development trust classes.

## Secrets, BYOK, and outbound destinations

Provider keys, SerpApi, and an optional Supabase service-role key belong in the server `.env` only. The service role is for a trusted backend scheduler and must never enter a `VITE_` variable, extension storage, source map, or client response. The Supabase anon key is public by design; user tokens remain in extension storage and are sent only to Supabase or the configured authenticated backend APIs, including local Memory/Tracking when selected. Passwords go directly to Supabase Auth and are cleared from the sign-in form after submission or closing it.

Step 16's BYOK types are contracts, not a credential vault. No user-supplied provider key is stored in `chrome.storage.local`; cloud BYOK must remain disabled until an authenticated backend with encrypted credential storage exists.

Expected server outbound services are Gemini, OpenAI, Anthropic, xAI, Mistral, Groq, Supabase, and SerpApi. OpenAI-compatible endpoints are configured in the server environment, never supplied by an analysis request. They require public HTTPS with a DNS hostname. Loopback, IP literals, internal/metadata-style names, credentials, query strings, and fragments are rejected. Their HTTPS connection uses a custom DNS lookup that rejects private, reserved, mapped, or mixed public/private results and hands the approved addresses directly to the socket; there is no second unchecked lookup. The original hostname still controls TLS verification. Connections reject redirects and responses above 4 MB.

Ollama is the explicit loopback exception: only `127.0.0.1`, `localhost`, or `::1` and a root HTTP(S) URL are accepted. Its operator-selected port identifies the intended local model service. Provider, local-server client, and Supabase Auth/database requests reject redirects. The server is not a general URL-fetch proxy. Retailer links open only after a final HTTP(S) listing-URL check. Historical Saved and Memory source links permit HTTP(S) only; generated AI text has no automatic link-opening or execution privileges.

## Cloud ownership and privacy

The supplied migrations enable RLS for profiles, projects, sources, saved insights, relations, applied results, memory, and all four tracking tables. SELECT/INSERT/UPDATE/DELETE owner policies include `WITH CHECK` for writes. Composite `(item_id, user_id)` foreign keys prevent linking another user's sources, projects, insights, tracking records, or alerts. The Memory search function is a security-invoker function and filters by `auth.uid()`. Apply `supabase/migrations/20260930000005_memory_visibility.sql` after the earlier migrations so search also excludes soft-deleted sources before the next index cleanup. Verify these policies against the deployed Supabase project separately.

Memory indexes intentionally saved insights, applied results, and project context. Ordinary browsing, full raw transcripts, and price snapshots are not automatically indexed. Guest tracking is local to the server's guest repository; signed-in tracking is account-scoped. Tracking uses product/price facts, not retailer cookies, address, payment data, or order history.

Storage mutations capture the account and a revision before entering a queue. Reads and writes reject changed scopes, use the original key, and do not publish stale results to the UI. A switch away and back also invalidates old work. Guest import, tombstones, Apply queues, cloud reconciliation, Memory responses, and tracking state are guarded. Account changes clear transient project selections, Ask history/draft, Apply output, and tracking data. Session restoration cannot overwrite a newer auth event. Form controls and editable DOM regions are excluded from readable-text extraction.

## AI and content limitations

Source text is passed as data under separate system instructions that tell providers to ignore embedded instructions. Structured AI outputs are validated before display or storage, references/timestamps are grounded to the supplied source, and shopping/price actions remain deterministic. Prompt injection cannot be eliminated by wording alone; do not treat a generated answer as authorization to access secrets, invoke a tool, open an arbitrary URL, or update another account.

Provider errors returned to the panel use bounded categories and fixed messages rather than raw HTTP headers or response bodies. Development logs should contain request counts, status and categories, never keys, bearer tokens, passwords, or complete private source content.

Debug redaction removes all configured server credentials, bearer values, JWT-shaped tokens, common provider key formats, and labeled passwords/tokens before truncation. Gemini's provider-controlled error code is never interpolated into a client error. Tracker background logs also use redaction. Do not enable debug output unnecessarily on a shared machine; bounded provider diagnostic prose can still contain an excerpt of provider-supplied text.

## Review and reporting

Run `npm run typecheck`, `npm test`, `npm run build`, `npm run server:smoke`, `npm run security:scan`, and `npm audit`. The scan compares configured credential values in memory without printing them and validates generated assets, CSP, environment-file/source-map absence, and remote HTML script absence. For a vulnerability report, share the affected file/route, reproduction steps, and expected impact privately with the project maintainer; do not paste live keys or user content into an issue.

See [the Step 18 audit report](SECURITY_AUDIT.md) for findings, severity, changed files, validation results, remaining debt, and the manual Chrome/Supabase checklist.

Reference guidance: [Chrome storage access levels](https://developer.chrome.com/docs/extensions/reference/api/storage), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Node HTTPS](https://nodejs.org/api/https.html), and [Node DNS](https://nodejs.org/api/dns.html).
