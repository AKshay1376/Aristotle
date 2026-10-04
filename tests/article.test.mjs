import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { contents: `
  export { isArticlePage } from './src/article/detection.ts'
  export { buildArticleDocument, articleIdentity, matchingSection } from './src/article/document.ts'
  export { validateArticleDocument, validateArticleAnalysis } from './src/article/validation.ts'
  export { prepareArticleDisplay } from './src/components/articleDisplay.ts'
  export { chunkArticle, analyzeArticle } from './server/articleAnalysis.ts'
  export { retrieveContext } from './server/retrieval.ts'
  export { answerQuestion } from './server/ask.ts'
  export { validateAskRequest, validateAskAnswer } from './src/ask/validation.ts'
  export { sourceFromCurrentPage, manualSourceDraft, analysisDraft } from './src/saved/create.ts'
  export { createApplyRequest } from './src/apply/create.ts'
  export { buildMemoryCandidates } from './server/memory/items.ts'
`, resolveDir: process.cwd(), sourcefile: 'article-test-entry.ts' }, bundle: true, write: false, format: 'esm', platform: 'node' })
const article = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const pageUrl = 'https://example.com/blog/great-work?utm_source=newsletter'
const paragraph = 'Finding a promising question requires sustained curiosity, experimentation, and careful attention to what surprises you.'
const sections = [
  { heading: 'Finding What to Work On', anchorId: 'finding-work', text: `${paragraph}\n${paragraph}\n${'Explore related problems. '.repeat(30)}` },
  { heading: 'Staying Motivated', anchorId: 'motivation', text: `${'Motivation grows from visible progress. '.repeat(35)}` },
]
const page = { status: 'connected', pageType: 'article', title: 'How to Do Great Work', url: pageUrl, hostname: 'example.com', tabId: 2 }
const content = { status: 'ready', content: { url: pageUrl, title: page.title,
  canonicalUrl: 'https://example.com/blog/great-work', description: 'A long essay.',
  headings: [{ level: 2, text: sections[0].heading }], mainText: 'Repeated site chrome',
  articleText: sections.map((item) => `${item.heading}\n${item.text}`).join('\n'), article: { author: 'Example Author', publication: 'Example Blog',
    publishedAt: '2026-01-01', sections } } }
const document = article.buildArticleDocument(page, content)
const analysis = { tldr: 'The author argues that curiosity and steady progress help sustain good work.', coreThesis: 'Choose questions that keep your curiosity alive.',
  keyIdeas: [{ title: 'Follow curiosity', explanation: 'Notice surprising questions.', section: sections[0].heading }],
  arguments: [{ claim: 'Progress supports motivation', reasoning: 'Visible movement encourages continued work.', evidence: null, section: sections[1].heading }],
  frameworks: [], examples: [], actionItems: [{ action: 'Write down surprising questions', reason: null, section: null }], questionsOrCaveats: [] }

test('article detection accepts substantial articles, metadata, news, blogs, and documentation', () => {
  const base = { articleChars: 0, articleParagraphs: 0, mainChars: 800, mainParagraphs: 3, mainHeadings: 2,
    ogArticle: false, schemaArticle: false, publicationMetadata: false }
  assert.equal(article.isArticlePage(pageUrl, { ...base, articleChars: 900, articleParagraphs: 4 }), true)
  assert.equal(article.isArticlePage(pageUrl, { ...base, ogArticle: true }), true)
  assert.equal(article.isArticlePage(pageUrl, { ...base, schemaArticle: true }), true)
  assert.equal(article.isArticlePage('https://news.example.com/story', { ...base, mainChars: 1500, mainParagraphs: 5, publicationMetadata: true }), true)
  assert.equal(article.isArticlePage('https://example.com/docs/getting-started', base), true)
  assert.equal(article.isArticlePage('https://example.com/dashboard', base), false)
  assert.equal(article.isArticlePage('https://example.com/search?q=work', { ...base, ogArticle: true }), false)
  assert.equal(article.isArticlePage('https://amazon.com/product/book', { ...base, articleChars: 900, articleParagraphs: 4 }), false)
  assert.equal(article.isArticlePage('https://x.com/home', { ...base, articleChars: 900, articleParagraphs: 4 }), false)
})

test('article document cleans repeated paragraphs, retains metadata and real anchors, and changes cache identity with content', () => {
  assert.ok(document)
  assert.equal(document.author, 'Example Author')
  assert.equal(document.publication, 'Example Blog')
  assert.equal(document.body.split(paragraph).length - 1, 1)
  assert.equal(document.wordCount > 100, true)
  assert.equal(article.matchingSection(document, sections[0].heading).anchorId, 'finding-work')
  assert.equal(article.matchingSection(document, 'Invented Heading'), undefined)
  assert.equal(article.articleIdentity(document).startsWith('https://example.com/blog/great-work#'), true)
  assert.notEqual(article.articleIdentity({ ...document, body: `${document.body} Updated.` }), article.articleIdentity(document))
  assert.equal(article.buildArticleDocument(page, { status: 'unavailable' }), undefined)
  assert.equal(article.buildArticleDocument(page, { status: 'ready', content: { ...content.content, url: 'https://another.example.com' } }), undefined)
  assert.equal(article.buildArticleDocument(page, { status: 'ready', content: { ...content.content, articleText: 'Paywall', article: { sections: [] }, mainText: 'Paywall' } }), undefined)
  const partial = article.buildArticleDocument(page, { status: 'ready', content: { ...content.content,
    articleText: 'Short article. '.repeat(40), article: { sections: [] }, mainText: 'Short article. '.repeat(40) } })
  assert.equal(partial?.partial, true)
})

test('structured article analysis validates and display hides blanks and duplicate insights', () => {
  assert.ok(article.validateArticleDocument(document))
  assert.equal(article.validateArticleDocument({ ...document, body: '' }), undefined)
  const validated = article.validateArticleAnalysis(analysis, document)
  assert.equal(validated.keyIdeas[0].section, sections[0].heading)
  assert.equal(article.validateArticleAnalysis({ ...analysis, keyIdeas: undefined }, document), undefined)
  const display = article.prepareArticleDisplay({ ...validated, keyIdeas: [...validated.keyIdeas,
    { title: ' Follow curiosity ', explanation: 'Duplicate.' }, { title: '', explanation: 'Blank.' }] })
  assert.equal(display.keyIdeas.length, 1)
  assert.equal(display.frameworks.length, 0)
  assert.equal(display.questionsOrCaveats.length, 0)
})

test('normal article uses one generation; long article chunks by sections and merges', async () => {
  let calls = 0
  let firstPayload
  const provider = { providerName: 'gemini', modelName: 'configured-flash-model',
    analysisPolicy: { singlePassMaxChars: 100_000, chunkChars: 50_000, concurrency: 1 },
    async generate(_system, input, _signal, onRequest, output) {
      onRequest?.(); calls++
      firstPayload ??= JSON.parse(input)
      assert.equal(output.name, 'article_analysis')
      return analysis
    } }
  const result = await article.analyzeArticle(document, provider, new AbortController().signal)
  assert.equal(calls, 1)
  assert.equal(firstPayload.metadata.author, 'Example Author')
  assert.equal(result.keyIdeas.length, 1)
  const longDocument = { ...document, sections: Array.from({ length: 4 }, (_, index) => ({ heading: `Section ${index}`,
    text: `${'Long article passage with evidence. '.repeat(70)}${index}` })), body: 'x'.repeat(9_000) }
  const chunks = article.chunkArticle(longDocument, 1_500)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.some((chunk) => chunk.text.includes('[Section: Section 0]')))
  calls = 0
  await article.analyzeArticle(longDocument, { ...provider, analysisPolicy: { singlePassMaxChars: 1_000, chunkChars: 1_500, concurrency: 1 } }, new AbortController().signal)
  assert.equal(calls, chunks.length + 1)
})

test('Ask retrieves relevant article sections and preserves only real references', () => {
  const request = { question: 'What does the article say about motivation?', source: {
    kind: 'webpage', url: pageUrl, title: page.title, mainText: document.body,
    articleText: document.body, headings: document.headings, isArticle: true, sections: document.sections } }
  const retrieved = article.retrieveContext(request)
  assert.ok(retrieved.excerpts.join(' ').includes('Motivation grows'))
  assert.ok(retrieved.excerpts.length <= 3)
  assert.ok(retrieved.sections.some((item) => item.heading === 'Staying Motivated' && item.anchorId === 'motivation'))
  assert.ok(retrieved.excerpts.join('').length < document.body.length)
})

test('article Ask validates context and returns only section references found in selected excerpts', async () => {
  const request = article.validateAskRequest({ question: 'What does the article say about motivation?', source: {
    kind: 'webpage', url: pageUrl, title: page.title, mainText: document.body,
    articleText: document.body, headings: document.headings, isArticle: true, sections: document.sections } })
  assert.ok(request)
  const answer = await article.answerQuestion(request, { modelName: 'configured-flash-model',
    async generate(_system, payload, _signal, _onRequest, output) {
      assert.equal(output.name, 'article_answer')
      assert.ok(JSON.parse(payload).excerpts.join(' ').includes('Motivation grows'))
      return { answer: 'The article says visible progress supports motivation.',
        sections: ['Staying Motivated', 'Invented Section'] }
    } }, new AbortController().signal)
  assert.deepEqual(answer.timestamps, [])
  assert.deepEqual(answer.sections, [{ heading: 'Staying Motivated', anchorId: 'motivation' }])
  assert.deepEqual(article.validateAskAnswer(answer), answer)
})

test('article insight and source save feed existing Apply and intentional Memory paths', () => {
  const source = article.sourceFromCurrentPage(page, content)
  assert.equal(source.type, 'article')
  const fullSource = article.manualSourceDraft(source, content, { status: 'idle' })
  assert.equal(fullSource.origin, 'page')
  assert.equal(fullSource.source.url, pageUrl)
  assert.ok(fullSource.content.includes('Finding What to Work On'))
  const insight = article.analysisDraft(source, 'Follow curiosity', 'Notice surprising questions.\nSection: Finding What to Work On')
  assert.equal(insight.origin, 'analysis')
  assert.equal(insight.timestamp, undefined)
  const project = { id: 'p1', name: 'Amari', description: 'Premium chocolates', goals: ['Improve creative direction'] }
  const request = article.createApplyRequest({ kind: 'current' }, project, page, content,
    { status: 'unavailable' }, { status: 'idle' }, [])
  assert.equal(request.source.type, 'article')
  assert.equal(request.articleSections[0].heading, 'Finding What to Work On')
  const unsaved = article.buildMemoryCandidates({ projects: [], sources: [{ id: 's1', title: page.title, url: pageUrl }],
    insights: [], relations: [], applied: [] })
  assert.equal(unsaved.length, 0)
  const saved = article.buildMemoryCandidates({ projects: [], sources: [{ id: 's1', title: page.title, url: pageUrl }],
    insights: [{ id: 'i1', title: insight.title, content: insight.content, source_id: 's1', origin: 'analysis', updated_at: '2026-09-28' }],
    relations: [], applied: [] })
  assert.equal(saved.length, 1)
  assert.equal(saved[0].sourceUrl, pageUrl)
  assert.equal(saved[0].sourceTimestampSeconds, null)
})
