# Recent Sessions

Recent Sessions is a local working history of Aristotle actions. It is separate from Saved Insights, Projects, Memory, and Chrome browsing history. It does not use the AI server, Supabase, or the Chrome history API.

## Model and creation

`RecentSession` has a stable `sourceKey`, app/page type, safe title and URL, source identity, optional Project and context summary, bounded Ask thread, bounded analysis or Skill result, visual mode, activity labels, timestamps, and pin state. The store is in `src/recents/model.ts` and `src/recents/store.ts`; the React hook in `src/recents/useRecentSessions.ts` is the single update path.

Reading or visiting a page only loads existing Recents. A session is created after Ask, Understand, a Skill, Save, Apply, a visual mode choice, or an explicit Project or Context action. Subsequent changes to that active session are debounced. `pagehide` and source changes flush pending writes without delaying navigation.

YouTube sessions use the video ID, including `youtu.be` links. Gmail threads use their thread ID, GitHub views use repository/path/PR identity, products use a hash of the extracted product source ID when available, and other pages use a safe URL with tracking query and fragment removed. Returning to the same key updates one session.

## Restore and source safety

The Recents view supports local search, pin/unpin, delete, clear all with confirmation, restore, and explicit Open source. The Command Palette has Open Recents and up to ten recent-title commands. Opening or searching Recents makes no AI or network request.

Restore shows the stored Ask conversation and analysis or Skill result without sending old messages to the model. If the source matches the current tab, its Ask thread and supported visual mode are restored to the live view. If it does not match, previous results appear as a static snapshot marked **Source unavailable**; Open source is a separate user action. The old DOM is never restored.

The active Project is selected only if it still exists; otherwise Aristotle selects No Project. Saved Insight references are restored only if their IDs still exist. Saved Memory metadata is bounded and restored only for supported source types. Source selections are always discarded. Current-source context is disabled when restoring over a different source.

## Local privacy and limits

The versioned key is `aristotle_recent_sessions_v1` in `chrome.storage.local`, scoped to the current account identity. The limit is 75 sessions; at most one quarter can be pinned. Pinned items appear first and survive ordinary oldest-updated cleanup. Session updates are debounced by 350 ms. Ask history is capped at 12 messages, text at 1,200 characters per message (600 for Gmail/GitHub), analysis at eight groups of eight items, and context references at four items.

Only named model fields are written. No raw DOM, Gmail extraction body, GitHub file, cookies, form values, or source override is copied into Recents. Gmail card titles default to a generic label; after an explicit Gmail thread Skill, a visible thread subject may replace it. Stored Ask and result text passes through bounded redaction for common secrets, codes, payment numbers, and Gmail email addresses/amounts. This filter reduces risk but cannot recognize every sensitive phrase a user might type into Ask. Delete or Clear all removes only this local history key, leaving Saved Insights, Projects, Memory, and source caches alone.

## Adding a Skill

Call `recent.mark('Skill')` from the existing App Skill action after explicit execution. Keep the Skill result in the current Ask conversation or an Aristotle-generated bounded summary; never pass extracted source text or a DOM object to `RecentCapture`. Add source-specific identity in `recentSource` only when it is stable and safe to store, and update the redaction and deduplication tests. New fields must be explicitly whitelisted by `sanitizeRecentCapture` before persistence.

## Chrome check

Load the built extension and test a YouTube video, Gmail thread, GitHub PR, and product. Use Aristotle on each source, navigate away, then open Recents. Restore each snapshot, confirm the old source is not opened automatically, and use Open source separately. Delete one item and Clear all; verify Saved, Projects, and Memory remain. In DevTools Network, searching Recents should produce no AI/server requests.
