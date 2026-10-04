# Aristotle Skills

## Architecture

`src/skills/detect.ts` classifies the active tab locally from its hostname, path, fragment, and existing source classification. It returns a stable `app` and `pageType`. Detection does not call a server or read Gmail/GitHub message bodies.

`src/skills/registry.ts` combines the Generic Web, YouTube, Gmail, GitHub, and Product packs. Every skill owns its availability rule, preview, priority, and execution effect. Suggested Actions and the Command Palette both use this registry. Contextual skills rank ahead of generic commands. Generic skills remain available on supported pages.

Stable view IDs: `generic.page`, `generic.article`, `youtube.video`, `gmail.inbox`, `gmail.search`, `gmail.thread`, `github.repository`, `github.file`, `github.issue`, `github.pull_request`, and `product.detail`.

YouTube and Product skills dispatch into the existing analysis, Ask, comparison, recommendation, and tracking actions. They do not add another provider request when opening Aristotle or switching views.

## Privacy and trust

Opening Gmail or GitHub does not transmit source content. Their normal background page extraction returns metadata only. App view extraction runs in the content script only after the user chooses a skill or submits an Ask question. Gmail reads at most 30 visible rows or 12 visible thread messages and caps serialized text at 20,000 characters. GitHub reads visible semantic content only and caps it at 30,000 characters. DOM nodes are not stored; the returned document is transient and scoped to the active tab and exact URL.

The user sees an action preview before running a Suggested Action. The source is passed as a webpage Ask source through the existing server validation and untrusted-source prompt boundary. Webpage, email, README, issue, and diff text cannot become privileged instructions. The response uses the existing Chat presentation, Save answer, Apply to Project, and Saved/Memory flow. Gmail classification also validates a structured list of email records before rendering cards. Draft reply remains an Aristotle answer for review; it never writes to Gmail.

No new Chrome permissions or host permissions were added. The existing content script and `tabs` messaging permissions are used. No Gmail or GitHub write API is called.

## Adding an app or action

1. Add a stable app/view ID and conservative URL classifier in `detect.ts`. Avoid title-only classification.
2. Add a pack under `src/skills/<app>/` with unique IDs, availability, preview, keywords, and an execution effect. Register it in `registry.ts`.
3. If generic extraction is insufficient, add a bounded, visible-only extractor in `documents.ts`. Do not scan hidden content or unrelated tabs. Keep extraction behind an explicit action.
4. Reuse an existing Ask/analysis result and persistence path. If adding structured output, validate it before rendering.
5. Test detection, availability, action ranking, extraction bounds, URL changes, no request on open, prompt boundaries, and current-source regressions. Run typecheck, all tests, dev/production builds, smoke tests, credential scans, and npm audit.

## Current limits

Gmail and GitHub markup can change. When a semantic root or visible content cannot be read reliably, Aristotle reports “Aristotle could not reliably read this view.” Gmail list analysis is limited to visible rows and previews; it cannot claim a whole-mailbox summary. GitHub analysis is limited to the currently visible repository, file, issue, or pull request content; it cannot claim repository-wide search or a complete diff when those are not visible. Classification is an assistive suggestion and does not apply Gmail labels. Draft replies are not sent. GitHub content is never written.
