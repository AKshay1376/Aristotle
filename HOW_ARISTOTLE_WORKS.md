# How Aristotle works

Aristotle opens in Chrome's native side panel. It watches the active tab and shows its title, site, page type, and extraction status. A content script reads bounded, useful page content from ordinary websites. YouTube watch pages also provide caption segments with timestamps when captions are available. Chrome internal pages cannot be read.

**Understand** analyzes the current source through the local server. The source type determines the analysis: video transcript, article, visible X post or thread, or product details. Product comparison, alternatives, and opt-in price tracking use the product search provider. **Ask** selects relevant source excerpts, then returns an answer grounded in that context. Results are validated before appearing in the panel. Session caches avoid repeating unchanged analyses.

**Save** creates an explicit Saved Insight. Saved items can be assigned to Projects, and **Apply** uses a selected source or insight with one Project's context. Browsing, analyzing, and asking do not automatically save content. Without cloud setup, Saved Insights and Projects remain local. Signing in can sync those records to Supabase; Semantic Memory indexes saved knowledge intentionally, rather than every page visited.

The extension never bundles provider keys. Its local server listens on `127.0.0.1:8765`, accepts the configured extension origin, and calls Gemini or OpenAI for AI work. SerpApi is optional for shopping search. See [AI_PIPELINE.md](AI_PIPELINE.md) for request details and [DEVELOPMENT.md](DEVELOPMENT.md) for setup.
