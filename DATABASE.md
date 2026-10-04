# Data and storage

Production migration order, scheduler lease permissions, RLS checks and backup expectations are maintained in [DEPLOYMENT.md](DEPLOYMENT.md). The new scheduler coordination table contains no user content and is accessible only to the hosted service role.

Aristotle was previously named Atreus. Some internal storage keys and environment variables retain the ATREUS/atreus prefix for backward compatibility.

The branding rename does not migrate stored records, cache namespaces, auth sessions, API routes or headers, source IDs, or database schemas. Existing `.env` settings continue to work. Keep loading the same `dist/` directory and use **Reload** on the existing Chrome extension to preserve its ID and local data.

## Chrome storage

`chrome.storage.local` stores Saved Insights (`atreus_saved_insights_v1`), Projects (`atreus_projects_v1`), deletion tombstones (`atreus_deleted_v1`), queued Apply results (`atreus_applied_results_v1`), migration decisions (`atreus_migration_decision_v1`), and the tracking view cache (`atreus_tracking_cache_v1:<account or guest>`). Account data uses an ID suffix through `src/cloud/scope.ts`; guest data uses the base keys. Auth session storage is configured in `src/cloud/client.ts`. Do not rename these keys without a migration.

`chrome.storage.session` holds analysis, transcript, comparison, and recommendation caches. Their keys include source and, where needed, backend or content identity. Caches are validated on read and can be discarded without losing Saved data. The local server also keeps guest price tracking in the Git-ignored `.atreus-tracking.json` file.

## Supabase

Apply migrations in `supabase/migrations/` order:

| Table | Purpose |
| --- | --- |
| `profiles` | User profile anchor |
| `projects` | Project metadata and context |
| `sources` | Normalized source identity and display metadata |
| `saved_insights` | Intentionally saved knowledge, timestamps, and source relation |
| `project_insights` | Many-to-many Project assignments |
| `applied_results` | Saved Apply outputs |
| `memory_items` | Embeddings of saved knowledge for semantic retrieval |
| `tracked_products`, `price_snapshots`, `price_alerts`, `alert_events` | Opt-in price history and alert delivery |

User-owned tables have row level security. Composite owner foreign keys protect cross-table relations. `src/cloud/mappers.ts` converts application models to rows; `src/cloud/sync.ts` reconciles local and remote versions, deletion tombstones, and in-flight edits. Guest import is an explicit user decision handled in `src/cloud/migration.ts`. The optional server service role is for scheduled tracking only and must never be bundled into the extension.
