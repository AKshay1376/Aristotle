# AI providers

## Architecture

`server/ai/gateway.ts` is the generation entry point for Video, Article, X, Product, Ask, Apply, and Memory Ask. Feature prompts and domain validators remain in their existing modules. The gateway constructs a normalized request (`system`, messages, JSON schema, cancellation, task) and selects a configured adapter from `server/ai/registry.ts`. Adapters return normalized structured output, optional usage, and latency. Domain validators still decide whether a generated answer is valid. The Gemini and OpenAI adapters reuse their existing implementations, including Gemini's bounded 429 retry. The other adapters use their providers' HTTPS or loopback JSON APIs.

The model registry contains only models explicitly named in server configuration. It records provider, ID, display name, capabilities, optional configured context window, structured-output support, streaming support, broad cost/speed tiers, and enabled state. Aristotle does not invent model IDs or fetch a live provider catalog. An unknown or disabled model cannot be selected. Configure `ATREUS_<PROVIDER>_CONTEXT_TOKENS` for a known model's input budget when appropriate; the gateway reserves room for output. Long video analysis still chunks on caption boundaries.

## Server configuration

All secrets belong in the server-side `.env` or process environment. `ATREUS_AI_PROVIDER` and `ATREUS_AI_MODEL` select the legacy default. Additional models require the matching model variable and credential:

| Provider | Credential | Model ID | Endpoint |
| --- | --- | --- | --- |
| Gemini | `GEMINI_API_KEY` | `ATREUS_GEMINI_MODEL` | Built in |
| OpenAI | `OPENAI_API_KEY` | `ATREUS_OPENAI_MODEL` | Built in |
| Anthropic | `ANTHROPIC_API_KEY` | `ATREUS_ANTHROPIC_MODEL` | Built in |
| xAI | `XAI_API_KEY` | `ATREUS_XAI_MODEL` | Built in |
| Mistral | `MISTRAL_API_KEY` | `ATREUS_MISTRAL_MODEL` | Built in |
| Groq | `GROQ_API_KEY` | `ATREUS_GROQ_MODEL` | Built in |
| OpenAI compatible | `ATREUS_OPENAI_COMPATIBLE_API_KEY` when required | `ATREUS_OPENAI_COMPATIBLE_MODEL` | `ATREUS_OPENAI_COMPATIBLE_BASE_URL` ending at the API root, such as `/v1` |
| Ollama | None | `ATREUS_OLLAMA_MODEL` | `ATREUS_OLLAMA_BASE_URL`, such as `http://127.0.0.1:11434` |

For the default provider, `ATREUS_AI_MODEL` is the authoritative model ID. Set the matching additional model variable only when you also want that provider available as an additional configured model. Do not use a ChatGPT website subscription or website cookies as an API credential. Ollama URLs must use loopback HTTP(S) with no path. OpenAI-compatible endpoints require public HTTPS; localhost and private/internal destinations are rejected, including addresses returned by DNS at connection time. Requests do not follow redirects. Neither endpoint type may contain URL credentials, query strings, or fragments. Aristotle never opens a local endpoint to the public network; the local Aristotle server stays bound to `127.0.0.1`.

## Routing and fallback

The AI menu stores a non-secret default choice, optional task overrides, and a fallback toggle in `chrome.storage.local`. Tasks include quick summary, video analysis, long-video section/merge, article, X, product, current-source Ask, Memory Ask, and Apply to Context. Auto considers only enabled, configured models with text-generation and structured-output capability. It prefers the configured default provider, then native structured output; a model in the 30-second failure cooling period ranks last. An explicit model is first unless it is temporarily cooled and fallback is enabled. A manual model that is not configured returns a model-unavailable error; it is not silently replaced.

Fallback is allowed only for a known pre-generation rate limit, provider/model unavailability, or context-limit error. Invalid credentials, invalid input, malformed response, network ambiguity, and timeouts do not trigger another paid generation. The gateway will not switch providers once an adapter has successfully generated output in the current operation. The same selected adapter handles all calls in one long-video operation. Actual provider/model identity is returned with analysis results and used for session cache writes; cache keys also include analysis version. Embedding cache and Gemini embedding configuration are independent.

`GET /health` reports configured generation providers, model metadata, selected provider/model, routing mode, and Memory status. It never includes credentials. Ollama's availability is probed on loopback and cached briefly; other provider status is configuration and recent error based, so it does not guarantee remote service health. Gateway debug logs, enabled with `ATREUS_DEBUG=true`, contain task, provider/model, latency, token counts when supplied, request/fallback counts, and error categories. They do not log source text or credentials.

## Credential modes and production boundary

Local development uses server environment variables. `server/ai/connections.ts` defines managed, BYOK, official OAuth, and local connection records plus an encrypted credential-vault interface. It stores no key and implements no browser credential collection. Production BYOK needs an authenticated Aristotle backend, encrypted secret storage, access controls, credential rotation, and audit handling before it can be enabled. Official OAuth requires a provider-supported developer flow; provider website passwords, sessions, and cookies are never used. Only non-secret model preferences are stored in the extension today; they are not yet synced across accounts.

## Adding a provider

Add its provider ID and server-side configuration mapping, define a `GenerationAdapter` that translates normalized requests and returns structured output plus stable `ProviderError` categories, register it in the gateway, and add mocked HTTP/validation tests. Keep exact model IDs in configuration, never in feature modules. If native JSON schema is unsupported for a configured model, instruct the model to return JSON and let the existing domain validator enforce the schema. If embedding support is desired, implement it separately from generation routing.

The Anthropic adapter uses Messages API JSON schema output; Mistral uses chat-completion JSON schema output; xAI, Groq, and generic compatible endpoints use chat completions with JSON prompting followed by Aristotle validation; Ollama uses `/api/chat` with a JSON schema format. Verify model-specific structured-output availability and quota with the provider before using a new model in production.
