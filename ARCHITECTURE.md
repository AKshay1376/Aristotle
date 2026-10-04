# Architecture

```text
Host Chrome tab ── content script (DOM and captions) ──> shared React App
       │                    │                                  │
       └── tab metadata ────┴──> feature hooks and models ────┤
                                                               ├── session cache
                                                               ├── local Saved / Projects
                                                               └── local HTTP server
                                                                       ├── AI gateway → generation adapters
                                                                       ├── Gemini embedding provider
                                                                       ├── shopping provider
                                                                       └── optional Supabase Memory

Chrome local storage <──> cloud sync and row mappers <──> Supabase (owner RLS)
```

- `extension/` owns the service worker, toolbar/fallback routing, validated floating-frame bindings, local UI preferences, alarms, and notifications. `src/content/` owns DOM selectors and extraction. Chrome internal pages use the native fallback and cannot be read.
- `src/workspace/` owns the lightweight page shell, layout validation/clamping, shared glass tokens and lazy extension-origin React entry. The open outer Shadow DOM contains only public controls and layout; private App data remains in the cross-origin iframe's open Shadow DOM. Runtime bootstrap validates the ticket, host tab/document, frame ID/document and extension origin before mounting private hooks. No webpage messaging bridge exposes knowledge or capabilities. WAR resources are generated from the floating entry's exact dependency graph.
- `src/appearance/` defines bounded theme/intensity IDs, semantic palettes, one browser-local preference store and per-root adopted token sheets. Trusted native/private entries subscribe outside React; the worker distributes only validated public appearance IDs to supported content-script hosts. Inner Shadow declarations protect tokens from webpage variables, and the selection toolbar inherits the outer root's same sheet. Appearance changes never enter source/knowledge/provider hooks. System and reduced-transparency media listeners are bounded to the lifetime of each root.
- `src/App.tsx` coordinates shared application state and layout. `src/app/` refines active source metadata. Hooks manage active-source cancellation, request state, and cache reuse. Domain modules under `src/youtube/`, `src/article/`, `src/x/`, `src/shopping/`, `src/ask/`, and `src/apply/` build and validate feature data. `src/components/` renders it.
- `src/selection/` captures bounded, serializable passages locally and mounts contextual controls inside the existing outer Shadow DOM. Explicit actions cross the authenticated host/worker/private-frame channel; selected text is never broadcast or sent on capture. Sequence numbers reject delayed deliveries after a newer action/clear. The shared App owns the removable context collection and reuses Ask, Saved, Apply and KnowledgeVisualization. Captured-passage Apply requests survive unrelated full-page extraction while retaining navigation/account cancellation.
- `src/browser/sessionCache.ts` contains best-effort Chrome session cache access. Feature-specific keys and validators stay with their hooks. Persisted Saved/Project data stays in domain storage modules; `src/cloud/` owns account scope, guest migration, reconciliation, tombstones, and database row mapping.
- `server/index.ts` loads configuration, checks host and extension origin, parses bounded JSON, dispatches routes, and maps errors. `server/memory/routes.ts` and `server/shopping/tracking/routes.ts` own their domain requests. Feature workflows call `server/ai/gateway.ts` through the existing analysis provider interface; the gateway selects a configured model and a provider adapter. Registry and routing policy live in `server/ai/registry.ts` and `server/ai/router.ts`. Generation preferences contain model identifiers only.

Both App surfaces use one configurable backend transport: loopback HTTP in development, configured HTTPS in production, and a separate loopback companion for explicit Ollama selections. CORS accepts only `chrome-extension://<ATREUS_EXTENSION_ID>`. Production API calls additionally require a Supabase session verified on the server. Provider keys and the scheduler service role key belong only in the backend environment. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are public client configuration; database RLS protects user rows. See [DEPLOYMENT.md](DEPLOYMENT.md) for runtime configuration, the hosted scheduler lease and the canonical production checklist.

Generation and embeddings have separate configuration and lifecycles. Changing the generation model does not re-embed saved knowledge. See [AI_PROVIDERS.md](AI_PROVIDERS.md) for routing, credential boundaries, and adapter details.

Source IDs and cache keys deliberately differ by purpose. `src/ask/context.ts` identifies the active conversational source, while Saved and cloud modules preserve their existing persisted fingerprints and normalized URLs. Changing those formats needs a migration.

