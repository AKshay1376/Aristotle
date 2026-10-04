# Development

## Setup

Use Node.js 22.12+ (Node 24 LTS recommended), npm, and Chrome 116+. `.nvmrc` selects Node 24 and CI checks Node 22/24. In this directory run `npm ci`, then `npm run build`. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist/`. Copy Aristotle's extension ID from that page.

Copy `.env.example` to the Git-ignored `.env` and set `ATREUS_EXTENSION_ID`, `ATREUS_AI_PROVIDER`, `ATREUS_AI_MODEL`, and the selected provider key. The example contains placeholders; keep real keys only in `.env` or server process environment. For Gemini the configured model is `gemini-3.5-flash-lite`; the existing alternative is `gemini-3.1-flash-lite`. Shopping search needs `SERPAPI_API_KEY`. Supabase Auth and cloud sync need `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; Memory also needs its Gemini embedding configuration. See `README.md` for feature walkthroughs and migration setup.

To configure additional generation providers, set that provider's key and exact model ID using the variables in [AI_PROVIDERS.md](AI_PROVIDERS.md). The AI menu in the side panel defaults to Auto; it lists only server-configured models. For local generation, run Ollama on loopback and configure its base URL and installed model. Browser storage receives model preferences, never provider credentials.

Run `npm run server:start` after building. The server listens at `http://127.0.0.1:8765`; `GET /health` reports provider and model without a key. Keep it running while testing AI features. After code edits, rebuild, reload the extension at `chrome://extensions`, and restart the server. `npm run dev` previews the React UI but does not replace an installed Chrome extension.

## Checks

```sh
npm run typecheck
npm test
npm run build
npm run server:smoke
npm run server:smoke:production
npm run security:scan
npm audit --audit-level=low
```

`npm run build` writes extension files to `dist/` and the server bundle to `server-dist/`. Check the manifest, content script, background script, and panel files in `dist/`. Never copy `.env` or a provider key into either build output. Server smoke tests check local HTTP behavior; live browser tests still need Chrome and the configured provider. For a manual pass, open a captioned YouTube video, an article, an X post, and a product page; check source detection, Understand, Ask, Save, Project Apply, and optional shopping tools. Navigate between sources to confirm stale content clears.

To test routing, configure two providers in `.env`, rebuild and restart the server, then reload the extension. Open **AI** in the Aristotle header and choose Auto or a specific configured model; the selection saves immediately and reloads the panel. Health shows configured provider status without secrets. A forced 429 test belongs in mocked gateway tests; a live 429 consumes provider quota and is not necessary for normal development.

## Production builds and Local AI

See [DEPLOYMENT.md](DEPLOYMENT.md) for the canonical hosted setup and public `.env.production.local` values. Run `npm run build:production`, then `npm run security:scan:production`. Production is configured through public build values and runtime-injected server secrets, not your development `.env`.

A hosted build can still use explicit Ollama selections through a separate local companion at `127.0.0.1:8765`. Configure its extension ID and installed model with the existing local variables. Keep the same public Supabase project for authenticated Memory context. Existing AI settings advertise available local Ollama models alongside cloud models. Explicit local requests disable cloud fallback. Users choosing cloud models need no local server.
