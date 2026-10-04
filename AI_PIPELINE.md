# AI pipeline

```text
Current source → bounded extraction → feature document / transcript
              → relevant excerpt retrieval → local server
              → AI gateway → selected generation adapter → structured validation → session cache → UI
```

The content script extracts visible page text and source metadata. YouTube caption handling keeps timestamps. Feature modules create typed, bounded requests; Ask and Apply select relevant transcript segments, article sections, or visible X posts instead of sending entire page DOMs. Source content is treated as untrusted input.

The local server validates requests before invoking the gateway. The registry includes only configured model IDs, and Auto routing deterministically chooses a compatible model. Existing Gemini/OpenAI implementations in `server/providers/` retain their retry and error behavior behind adapters; new adapters under `server/ai/providers/` normalize requests, responses, and errors. Analysis modules own prompts, single-pass or large-source chunking, merging, and structured response validation. Normal videos fit in one generation request; large sources use bounded chunks. Each analysis operation keeps one selected provider/model for its section and merge calls. The server does not return unchecked model output directly to the UI.

Fallback applies only to pre-generation rate limits, unavailable providers or models, and context-limit errors when a compatible model is configured. It does not retry elsewhere after a successful model response, or for ambiguous network/timeout failures, bad credentials, invalid requests, or malformed output. A temporary cooling period shifts Auto routing and manual selection with fallback enabled away from a failed model. Cache keys include source, analysis version, provider, and model; a fallback result carries its actual generation identity to the client cache. Gemini embeddings continue through the separate embedding provider. See [AI_PROVIDERS.md](AI_PROVIDERS.md).

## Long YouTube videos

The previous long-video limit was cumulative: caption parsers stopped at 10,000 segments or 300,000 characters, request validation enforced the same cap, and the 2 MB HTTP body limit could reject a large transcript. Analysis then used character thresholds and produced the full final schema for every small chunk. Four-way merges added provider requests, while the final result had no explicit coverage check. Ask selected short excerpts and could miss the rest of a broad question.

The current path normalizes and hashes ordered caption segments before analysis. It rejects an incomplete or oversized transcript explicitly; it never returns a prefix as a complete video. When YouTube supplies video duration, captions for a video of at least 20 minutes must reach 80% of it. The supported transcript ceiling is 50,000 segments and 1.5 million caption characters, with an 8 MB local request body limit. These are safety ceilings, not text sent in one model request.

The server estimates input tokens conservatively from characters and reserves room for instructions, metadata, JSON schemas, and output. Defaults are `ATREUS_VIDEO_SAFE_INPUT_TOKENS=24000`, `ATREUS_VIDEO_CHUNK_TARGET_TOKENS=14000`, and `ATREUS_VIDEO_CHUNK_CONCURRENCY=1`; concurrency is capped at two. Transcripts that fit use one analysis request. Longer transcripts split only between segments, with pauses preferred near the target size. Each section returns a compact validated summary with original timestamps. The final merge uses those summaries, reducing groups first only when the combined summaries exceed the safe budget. Timestamp references are checked against actual caption segment times.

Completed sections are cached in server memory by video ID, transcript hash, analysis version, provider/model, and chunk range/text. A later retry resumes those sections after a rate-limit or malformed section failure; the provider's bounded 429 retry remains in force. A failed run shows no partial final summary and reports approximate completed coverage. A completed result says **Entire transcript analyzed**. The sidebar polls local progress while analyzing and clears old progress/results when the source changes. Client session cache uses the same transcript hash and backend identity. Server-memory section caches reset when the local server restarts.

Broad Ask questions use cached section summaries when available, covering the whole transcript with compact context. Specific questions keep transcript excerpt retrieval and grounded timestamps. Without a section cache, broad Ask uses distributed excerpts from the transcript; its answer should not be treated as a complete new video analysis. YouTube chapters are not reliably supplied by the current caption path, so timing pauses are the available natural boundary signal.

The UI accepts only typed, validated results and reuses session cache entries for matching source and backend identities. Navigation invalidates visible stale state. Errors distinguish missing source context, provider rejection, rate limits, malformed output, and network or local server failures. Development logging is opt-in with `ATREUS_DEBUG=true` and must never include API keys or full authorization headers.

Shopping comparison and recommendations use SerpApi-backed product search and deterministic matching or ranking. Price tracking records observed offers and alerts; it does not require an AI generation request. Semantic Memory embeds intentionally saved knowledge in Supabase and retrieves owner-scoped matches before answering.
