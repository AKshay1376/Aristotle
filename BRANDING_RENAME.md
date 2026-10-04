# Aristotle branding rename report

## Product changes

The extension name, toolbar tooltip, HTML title, sidebar header, Ask labels, accessibility labels, loading and error copy, save notices, notification title, server startup text, and development log prefixes now use Aristotle. Documentation uses the new product name. The existing icon, tagline, layouts, permissions, AI providers, and feature behavior are preserved.

The private npm package name is now `aristotle` in both package.json and package-lock.json. Scripts and dependencies are unchanged. The build plugin's cosmetic name is `aristotle-manifest`.

## Files changed

Paths below are relative to the existing project directory, which remains `outputs/atreus`.

| Area | Files |
| --- | --- |
| Extension/build metadata | `extension/manifest.json`, `index.html`, `package.json`, `package-lock.json`, `vite.config.ts` |
| Background and notifications | `extension/background.ts`, `extension/priceNotifications.ts` |
| Main sidebar | `src/App.tsx`, `src/components/Header.tsx`, `src/components/Composer.tsx`, `src/components/Chat.tsx`, `src/components/QuickActions.tsx`, `src/components/sourcePresentation.ts` |
| Project type references | `src/components/ApplyProjectChooser.tsx`, `src/components/MemoryView.tsx`, `src/components/ProjectForm.tsx`, `src/components/ProjectsView.tsx`, `src/components/SavedInsightCard.tsx`, `src/components/SavedView.tsx`, `src/projects/types.ts`, `src/projects/storage.ts`, `src/projects/useProjects.ts`, `src/cloud/mappers.ts`, `src/cloud/sync.ts`, `src/apply/create.ts`, `src/apply/retrieval.ts` |
| Ask | `src/hooks/useAskAristotle.ts`, `src/ask/client.ts`, `src/ask/context.ts` |
| Client copy and logs | `src/ai/client.ts`, `src/apply/client.ts`, `src/apply/useApplyToContext.ts`, `src/article/client.ts`, `src/content/contentScript.ts`, `src/saved/create.ts`, `src/shopping/client.ts`, `src/shopping/comparison/client.ts`, `src/shopping/recommendations/client.ts`, `src/shopping/tracking/answers.ts`, `src/x/client.ts`, `src/youtube/transcript.ts` |
| Server copy and logs | `server/index.ts`, `server/analysis.ts`, `server/debug.ts`, `server/memory/ask.ts`, `server/shopping/tracking/routes.ts`, `server/shopping/tracking/scheduler.ts` |
| Documentation | `README.md`, `HOW_ARISTOTLE_WORKS.md`, `AI_PROVIDERS.md`, `DEVELOPMENT.md`, `DATABASE.md`, `SECURITY.md`, this report |
| Tests | `tests/content-context.test.mjs`, `tests/projects.test.mjs`, `tests/security.test.mjs`, `tests/server-smoke.mjs`, `tests/tracking.test.mjs`, `tests/ui.test.mjs` |

`ARCHITECTURE.md`, `AI_PIPELINE.md`, and `PERFORMANCE.md` were reviewed. Their existing neutral product text and configuration names needed no branding edits.

## Files and symbols renamed

- `HOW_ATREUS_WORKS.md` → `HOW_ARISTOTLE_WORKS.md`; README references updated.
- `src/hooks/useAskAtreus.ts` → `src/hooks/useAskAristotle.ts`; hook export, import, and call updated.
- The TypeScript interface `AtreusProject` → `AristotleProject`; all type references updated. Serialized project fields are unchanged.

## Compatibility retained

- Local storage keys: `atreus_saved_insights_v1`, `atreus_projects_v1`, `atreus_deleted_v1`, `atreus_applied_results_v1`, `atreus_migration_decision_v1`, `atreus_supabase_auth_v1`, `atreus_ai_preferences_v1`, account suffixes, and tracking view keys.
- Session cache namespaces for video/article/X/product analysis, captions, comparisons, and recommendations remain unchanged.
- Notification delivery and URL keys, alarm names, the content-script installation flag, and `.atreus-tracking.json` remain unchanged.
- Runtime messages (`ATREUS_EXTRACT_PAGE`, `ATREUS_CONTENT_READY`, `ATREUS_CONTENT_CHANGED`, `ATREUS_PRICE_ALERTS_READY`) and the `X-Atreus-AI-Preference` HTTP header remain unchanged.
- All `ATREUS_*` environment variables, `VITE_ATREUS_DEBUG`, and provider key variable names remain unchanged. Neither local `.env` nor `.env.example` was edited.
- API paths, Supabase tables, migration filenames, schemas, record IDs, source IDs, project relationships, authentication sessions, and persisted user text remain unchanged. No branding data migration runs.
- The extension directory and `dist/` path remain unchanged; the manifest has no key/ID change. Reload the existing unpacked installation to retain its Chrome extension ID and data.

The storage documentation contains the requested historical compatibility note. Existing user-saved content can still contain the former product name because it is preserved as user data. Diagnostic configuration errors continue to mention actual legacy environment variable names. There are no remaining old product-brand strings in the regenerated runtime output; the historical HTTP header is intentionally retained.

## Validation

- `npm run typecheck`: passed.
- `npm test`: 164 passed, 0 failed.
- Added a regression test loading hard-coded historical Saved Insights and Projects storage keys, preserving IDs, timestamps, project links, and deduplication, and verifying updates use the same storage keys.
- `npm run build`: passed; both `dist/` and `server-dist/` regenerated from source.
- `npm run server:smoke`: passed startup validation, environment loading, health, CORS, request validation, provider selection, and credential-free health responses.
- Built manifest: name `Aristotle`, toolbar title `Open Aristotle`, all referenced extension assets present.
- Credential scan: 9 generated files checked, 0 configured-secret matches, 0 credential-pattern matches, 0 environment or source-map files shipped. No secret values were printed.

Live Chrome and Supabase were not modified during this branding pass. Reload the existing extension in `chrome://extensions`, refresh existing webpages to use the new content scripts, and restart the local server with `npm run server:start` to use the regenerated server branding.
