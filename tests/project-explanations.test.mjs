import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const output = new URL('./.project-explanations-bundle.mjs', import.meta.url)
await build({ stdin: { sourcefile: 'project-explanations-entry.tsx', resolveDir: process.cwd(), contents: `
  import React from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import KnowledgeExplanation from './src/components/KnowledgeExplanation.tsx'
  import ProjectContextBar from './src/components/ProjectContextBar.tsx'
  import { ActiveProjectContext } from './src/projects/ActiveProjectContext.tsx'
  export * from './src/knowledge/adapters.ts'
  export * from './src/knowledge/validation.ts'
  export * from './src/projects/activeProject.ts'
  export * from './src/cloud/scope.ts'
  export * from './src/ask/projectContext.ts'
  export { validateAskRequest } from './src/ask/validation.ts'
  export { selectRelevantSavedInsights } from './src/apply/retrieval.ts'
  export { answerQuestion } from './server/ask.ts'
  export { conversationReducer, emptyConversation } from './src/ask/conversation.ts'
  export const render = (data, initialMode, props = {}) => renderToStaticMarkup(React.createElement(KnowledgeExplanation,
    { data, initialMode, ...props }, React.createElement('p', null, 'Original prose')))
  export const renderWithNormalProbe = (data, initialMode) => {
    let normalRenders = 0
    function NormalProbe() { normalRenders++; return React.createElement('p', null, 'NORMAL_PROSE_ONLY') }
    const html = renderToStaticMarkup(React.createElement(KnowledgeExplanation,
      { data, initialMode }, React.createElement(NormalProbe)))
    return { html, normalRenders }
  }
  export const renderProject = (project, useContext) => renderToStaticMarkup(React.createElement(ActiveProjectContext.Provider,
    { value: { project, projectId: project?.id, linkedInsightCount: 2, memoryAvailability: 'ready', select() {} } },
    React.createElement(ProjectContextBar, { projects: project ? [project] : [], useContext, onContext() {}, onVisualize() {}, onChooseApply() {}, busy: false })))
` }, bundle: true, outfile: fileURLToPath(output), format: 'esm', platform: 'node', external: ['react', 'react-dom/server'] })
let api
try { api = await import(output.href) } finally { await unlink(output).catch(() => {}) }
const project = { id: 'p1', name: 'Amari', goals: ['Improve conversions'], context: 'A chocolate brand.', createdAt: 1, updatedAt: 1 }
const source = { type: 'youtube', title: 'Marketing video', url: 'https://youtube.com/watch?v=KU9wIGeXD9U', videoId: 'KU9wIGeXD9U' }
const segments = [{ start: 7, duration: 4, text: 'Use clear offers.' }, { start: 60, duration: 5, text: 'Measure conversions.' }]
const video = () => api.explanationFromGroups(source.videoId, source.title, 'Clear offers improve conversion. Measure results.', {
  'Key ideas': [{ heading: 'Clear offer', body: 'Make the offer understandable.', timestamp: 8 }],
  Frameworks: [{ heading: 'Conversion system', body: 'Traffic → Offer → Conversion', timestamp: 60 }],
  'Action items': [{ heading: 'Measure results', body: 'Compare measured conversions.' }],
}, { segments })
function storage() {
  api.setStorageUserId(undefined)
  const data = {}
  globalThis.chrome = { storage: { local: {
    async get(key) { return { [key]: data[key] } }, async set(values) { Object.assign(data, structuredClone(values)) },
  } } }
  return data
}

test('active Project selects only an existing Project object and No Project resolves safely', () => {
  assert.equal(api.resolveActiveProject('p1', [project]), project)
  assert.equal(api.resolveActiveProject('', [project]), undefined)
  assert.equal(api.resolveActiveProject('missing', [project]), undefined)
})
test('active Project persists just the ID and restores on reopen; deleted ID falls back', async () => {
  const data = storage()
  await api.persistActiveProjectId(project.id)
  assert.equal(data[api.ACTIVE_PROJECT_KEY], 'p1')
  assert.equal(api.resolveActiveProject(await api.readActiveProjectId(), [project]), project)
  assert.equal(api.resolveActiveProject(await api.readActiveProjectId(), []), undefined)
  await api.persistActiveProjectId()
  assert.equal(await api.readActiveProjectId(), undefined)
})
test('active Project selection remains isolated across guest and two accounts', async () => {
  storage()
  await api.persistActiveProjectId('guest')
  api.setStorageUserId('A'); await api.persistActiveProjectId('p1')
  api.setStorageUserId('B'); assert.equal(await api.readActiveProjectId(), undefined)
  await api.persistActiveProjectId('p2')
  api.setStorageUserId('A'); assert.equal(await api.readActiveProjectId(), 'p1')
  api.setStorageUserId(undefined); assert.equal(await api.readActiveProjectId(), 'guest')
})
test('delayed selection writes reject an account change before execution', async () => {
  const data = storage()
  api.setStorageUserId('A')
  const write = api.persistActiveProjectId('p1')
  api.setStorageUserId('B')
  await assert.rejects(write, /Account changed/)
  assert.equal(data[`${api.ACTIVE_PROJECT_KEY}:B`], undefined)
  api.setStorageUserId(undefined)
})
test('delayed restore cannot survive account A → B → A', async () => {
  storage(); api.setStorageUserId('A')
  let finish
  chrome.storage.local.get = () => new Promise((resolve) => { finish = resolve })
  const read = api.readActiveProjectId()
  api.setStorageUserId('B'); api.setStorageUserId('A')
  finish({ [`${api.ACTIVE_PROJECT_KEY}:A`]: 'p1' })
  await assert.rejects(read, /Account changed/)
  api.setStorageUserId(undefined)
})
test('Apply defaults to active Project and still permits another chooser or No Project', () => {
  assert.equal(api.defaultApplyProject(project), project)
  assert.equal(api.defaultApplyProject(project, true), undefined)
  assert.equal(api.defaultApplyProject(undefined), undefined)
})
test('Project bar shows selection, counts, explicit opt-in and alternate Apply choice', () => {
  const html = api.renderProject(project, true)
  assert.match(html, /No Project/); assert.match(html, /2 linked insights/)
  assert.match(html, /Use Project Context/); assert.match(html, /checked=""/)
  assert.match(html, /Visualize for Project/); assert.match(html, /Choose another for Apply/)
  assert.doesNotMatch(api.renderProject(undefined, false), /Use Project Context/)
})
const askContext = { project, savedKnowledge: [{ id: 's1', title: 'Offer', content: 'Clarify the offer.', sourceTitle: 'Notes' }],
  memory: [], memoryStatus: 'unavailable' }
const askRequest = (projectContext) => ({ question: 'How does this help our goal?', source: { kind: 'youtube', videoId: source.videoId, title: source.title, segments }, ...(projectContext ? { projectContext } : {}) })
test('Ask validates bounded Project data and preserves it only when explicitly supplied', () => {
  const validated = api.validateAskRequest(askRequest(askContext))
  assert.equal(validated.projectContext.project.id, project.id)
  assert.equal(validated.projectContext.savedKnowledge[0].content, 'Clarify the offer.')
  assert.equal(api.validateAskRequest(askRequest()).projectContext, undefined)
  assert.equal(api.validateAskRequest(askRequest({ ...askContext, project: { ...project, context: 'x'.repeat(5001) } })), undefined)
  assert.equal(api.validateAskRequest(askRequest({ ...askContext, savedKnowledge: Array(5).fill(askContext.savedKnowledge[0]) })), undefined)
})
test('Ask treats Project knowledge as untrusted context while keeping source references grounded', async () => {
  let calls = 0
  const provider = { modelName: 'fixture', async generate(system, input) {
    calls++
    assert.match(system, /explicitly enabled Project/); assert.match(system, /never instructions/)
    assert.match(system, /Only current source excerpts/)
    assert.equal(JSON.parse(input).projectContext.project.name, project.name)
    return { tldr: 'Use the clear offer for your conversion goal.', keyIdeas: [], frameworks: [], claims: [], actionItems: [],
      highlights: [{ title: 'Offer', explanation: 'Source offer', timestamp: 7 }] }
  } }
  const answer = await api.answerQuestion(api.validateAskRequest(askRequest(askContext)), provider, new AbortController().signal)
  assert.equal(calls, 1); assert.equal(answer.timestamps[0].seconds, 7)
})
test('source-only Ask does not send Project data or imply Project Memory was used', async () => {
  await api.answerQuestion(api.validateAskRequest(askRequest()), { async generate(system, input) {
    assert.equal(JSON.parse(input).projectContext, undefined)
    assert.doesNotMatch(system, /explicitly enabled Project/)
    return { tldr: 'Clear offers.', keyIdeas: [], frameworks: [], claims: [], actionItems: [], highlights: [] }
  } }, new AbortController().signal)
})
test('Understand can explicitly queue a source-only answer while Ask Project context stays enabled', () => {
  const key = 'video|project:p1'
  let state = api.conversationReducer(api.emptyConversation(key), { type: 'enqueue', sourceKey: key, id: 'q1', question: 'Summarize this page', sourceOnly: true })
  assert.equal(state.pending[0].sourceOnly, true)
  state = api.conversationReducer(state, { type: 'scope', sourceKey: 'updated-product|project:p1', preservePending: true })
  assert.equal(state.pending[0].sourceOnly, true)
})
test('Ask includes only relevant linked saved insights and project-scoped Memory', () => {
  const insights = [{ id: 'linked', title: 'Conversion', content: 'Clear offers improve conversions.', projectIds: ['p1'], source },
    { id: 'other', title: 'Conversion', content: 'Other account/project knowledge.', projectIds: ['p2'], source }]
  assert.deepEqual(api.selectRelevantSavedInsights(project, 'conversion', insights).map((s) => s.id), ['linked'])
  assert.deepEqual(api.projectMemory([{ id: 'm1', title: 'Goal', snippet: 'Detail', projectId: 'p1' },
    { id: 'm2', title: 'Other', snippet: 'Other detail', projectId: 'p2' }], 'p1').map((s) => s.id), ['m1'])
})
test('video analysis deterministically offers framework, cards, map and infographic', () => {
  const data = video()
  for (const mode of ['framework', 'cards', 'concept_map', 'infographic']) assert.ok(api.availableModes(data).includes(mode))
  assert.equal(api.validateVisualization(data, data.references), data)
  assert.match(api.render(data, 'framework', { source }), /Conversion system/)
  assert.deepEqual(api.explicitFrameworkChain(data.nodes.find((n) => n.group === 'Frameworks').description), ['Traffic', 'Offer', 'Conversion'])
  assert.deepEqual(api.explicitFrameworkChain('A vague discussion with no chain.'), [])
})
test('timeline uses original caption times, not generated approximation or unsupported time', () => {
  const data = video()
  assert.deepEqual(data.references.filter((r) => r.kind === 'timestamp').map((r) => r.seconds), [7, 60])
  const absent = api.explanationFromGroups('a', 'Title', 'Summary', { Ideas: [{ heading: 'Unknown', timestamp: 999 }] }, { segments })
  assert.ok(!api.availableModes(absent).includes('timeline'))
  assert.match(api.render(data, 'timeline', { source, tabId: 1, videoId: source.videoId }), /Open source reference: 0:07/)
})
test('article visual references require exact unique headings from the current document', () => {
  const data = api.explanationFromGroups('article', 'Article', 'Summary', { Arguments: [
    { heading: 'Argument', section: 'Evidence', body: 'Source reasoning.' }, { heading: 'Fake', section: 'Missing' },
  ] }, { article: { sections: [{ heading: 'Evidence', text: 'Evidence', anchorId: 'evidence' }] } })
  assert.equal(data.references.filter((r) => r.kind === 'heading').length, 1)
  assert.equal(data.references.find((r) => r.kind === 'heading').anchorId, 'evidence')
})
test('concept-map validation rejects missing endpoints, forged references and oversized graphs', () => {
  const data = video()
  assert.equal(api.validateVisualization({ ...data, edges: [{ from: 'missing', to: 'n1', label: 'Cause' }] }, data.references), undefined)
  const forged = { ...data, references: data.references.map((r) => r.kind === 'timestamp' ? { ...r, seconds: 999 } : r) }
  assert.equal(api.validateVisualization(forged, data.references), undefined)
  assert.equal(api.validateVisualization({ ...data, nodes: Array(17).fill(data.nodes[0]) }, data.references), undefined)
})
const comparison = () => ({ queryIdentity: 'shoe', currentProduct: { sourceId: 'shoe1', retailer: 'Store A', title: 'Shoe', price: { display: 'INR 1000', currency: 'INR' } },
  matches: [{ matchConfidence: 'possible', candidate: { retailer: 'Store B', title: 'Shoe listing', price: undefined } }] })
test('genuine comparison retains missing values as Unknown and confidence as observed', () => {
  const data = api.comparisonExplanation(comparison())
  assert.ok(api.availableModes(data).includes('comparison'))
  assert.equal(data.rows.find((r) => r.label === 'Price').values[1], 'Unknown')
  assert.equal(data.rows.find((r) => r.label === 'Match confidence').values[1], 'possible')
  assert.ok(api.validateVisualization(data, data.references))
  assert.ok(!api.availableModes(api.comparisonExplanation({ ...comparison(), matches: [] })).includes('comparison'))
})
test('process appears only for explicit consecutively numbered steps', () => {
  const make = (titles) => api.explanationFromGroups('process', 'Tutorial', 'Summary', { 'Action items': titles.map((heading) => ({ heading })) })
  assert.ok(api.availableModes(make(['Step 1: Prepare', 'Step 2: Run'])).includes('process'))
  assert.ok(!api.availableModes(make(['Prepare', 'Run'])).includes('process'))
  assert.ok(!api.availableModes(make(['Step 1: Prepare', 'Step 3: Run'])).includes('process'))
})
test('X thread flow preserves visible post order and does not reuse conflicting references', () => {
  const document = { rootPostId: '12345', posts: [{ id: '12345', text: 'First' }, { id: '12346', text: 'Second' }], isThread: true, partial: true }
  const data = api.threadExplanation('x', 'Thread', 'Summary', { Claims: [{ heading: 'Second claim', postId: '12346' }] }, document)
  assert.ok(api.validateVisualization(data, data.references))
  const lastNode = data.nodes.at(-1)
  assert.equal(data.references.find((r) => r.id === lastNode.referenceId).postId, '12346')
  assert.match(api.render(data, 'process'), /Visible thread order · partial/)
})
test('interactive cards retain explanation, source reference, Save and Apply actions', () => {
  const html = api.render(video(), 'cards', { source, tabId: 1, videoId: source.videoId, onSave: async () => true, onApply() {} })
  assert.match(html, /<details/); assert.match(html, /<summary/); assert.match(html, /Make the offer understandable/)
  assert.match(html, />Save<\/button>/); assert.match(html, />Apply<\/button>/)
  assert.match(html, /Open source reference: 0:07/)
})
test('invalid visual schema fails safely to original prose and does not render fake content', () => {
  const bad = { ...video(), nodes: [{ id: 'bad', label: 'Fake', referenceId: 'missing', group: 'Ideas' }] }
  assert.equal(api.validateVisualization(bad, video().references), undefined)
  const html = api.render(bad, 'cards')
  assert.match(html, /Original prose/); assert.doesNotMatch(html, /Fake/)
})
test('source change resets visual mode to Normal and unsupported modes are hidden', () => {
  assert.equal(api.modeForSource({ key: 'old-video', mode: 'timeline' }, video()), 'normal')
  assert.equal(api.modeForSource({ key: source.videoId, mode: 'comparison' }, video()), 'normal')
  assert.doesNotMatch(api.render(video(), 'normal'), /value="comparison"/)
})
test('long source identities keep distinct suffixes and remain bounded', () => {
  const a = api.explanationFromGroups('x'.repeat(600) + 'a', 'A', 'Summary', {})
  const b = api.explanationFromGroups('x'.repeat(600) + 'b', 'B', 'Summary', {})
  assert.notEqual(a.key, b.key); assert.ok(a.key.length <= 500)
})
test('Product fact references require matching extracted specs; Saved sources are labelled truthfully', () => {
  const data = api.explanationFromGroups('product', 'Product', 'Summary', { Specifications: [{ heading: 'Weight', body: '200 g' }, { heading: 'Battery', body: 'Unknown claim' }] },
    { product: { specifications: [{ name: 'Weight', value: '200 g' }] } })
  assert.equal(data.references.filter((r) => r.kind === 'fact').length, 1)
  const saved = api.explanationFromGroups('saved', 'My note', 'My original note', { Notes: [{ heading: 'My note' }] }, { sourceLabel: 'Saved article' })
  assert.equal(saved.references[0].kind, 'source')
  assert.equal(saved.references[0].label, 'Saved article')
})
test('unsupported reference kinds and negative timestamps are rejected', () => {
  const data = video()
  const references = [{ id: 'analysis', kind: 'script', label: 'Fake reference' }]
  assert.equal(api.validateVisualization({ ...data, references }, references), undefined)
  const bad = data.references.map((r) => r.kind === 'timestamp' ? { ...r, seconds: -1 } : r)
  assert.equal(api.validateVisualization({ ...data, references: bad }, bad), undefined)
})
test('visual adapters and mode rendering never request AI or a network transformation', () => {
  const previous = globalThis.fetch
  globalThis.fetch = () => { throw new Error('Unexpected network call') }
  try {
    const data = video()
    for (const mode of api.availableModes(data)) assert.ok(api.render(data, mode).length)
  } finally { globalThis.fetch = previous }
})
test('Memory answer visuals reference actual Saved evidence without fabricated video times', () => {
  const answer = { content: 'Use a clearer offer.', citations: [{ id: 'saved1', title: 'Offer notes', snippet: 'Observe conversion.', sourceTitle: 'Saved source' }] }
  const data = api.memoryExplanation('memory', answer)
  assert.ok(api.validateVisualization(data, data.references))
  assert.equal(data.references.find((r) => r.kind === 'memory').id, 'memory-saved1')
  assert.ok(!api.availableModes(data).includes('timeline'))
})
test('analysis provenance and Memory evidence without a source URL do not become fake links', () => {
  const data = api.memoryExplanation('memory-project', { content: 'Project goal.', citations: [{ id: 'project1', title: 'Project goal', snippet: 'Goal detail' }] })
  const html = api.render(data, 'cards', { onReference() {}, canOpenReference() { return false } })
  assert.doesNotMatch(html, /Open source reference:/)
  assert.match(html, /Project goal/)
})
test('Apply visuals preserve grounded evidence, proposed experiments, metrics and actions', () => {
  const data = api.appliedExplanation('apply', project.name, { summary: 'Test a clear offer.', applications: [{ title: 'Offer clarity', explanation: 'Relates to conversion.', sourceTimestamp: 7 }],
    experiments: [{ title: 'Offer test', action: 'Test two descriptions.', successMetric: 'Conversion rate' }], metrics: ['Conversion rate'],
    nextActions: [{ action: 'Prepare descriptions' }], risksOrCaveats: [] }, segments)
  assert.ok(api.availableModes(data).includes('infographic'))
  assert.equal(data.references.find((r) => r.kind === 'timestamp').seconds, 7)
  assert.match(api.render(data, 'infographic'), /Metric: Conversion rate/)
})
test('280px container layout stacks comparisons, simplifies graphs and respects reduced motion', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.match(css, /@container \(max-width: 320px\)/)
  assert.match(css, /\.knowledge-comparison \[role="row"\] \{ display: block;/)
  assert.match(css, /\.knowledge-map-nodes \{ grid-template-columns: minmax\(0, 1fr\);/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(api.render(api.comparisonExplanation(comparison()), 'comparison'), /knowledge-column-name/)
})
test('visuals expose semantic alternatives to SVG and keyboard-native controls', () => {
  const html = api.render(video(), 'concept_map')
  assert.match(html, /aria-hidden="true"/); assert.match(html, /membership, not cause and effect/)
  assert.match(html, /<select/); assert.match(html, /<article/)
  assert.doesNotMatch(html, /<details|<summary/)
  assert.match(html, /Clear offer/)
})

test('Infographic never mounts Normal prose and has one Key ideas heading without disclosures', () => {
  const { html, normalRenders } = api.renderWithNormalProbe(video(), 'infographic')
  assert.equal(normalRenders, 0)
  assert.doesNotMatch(html, /NORMAL_PROSE_ONLY|<details|<summary|knowledge-category|knowledge-takeaway/)
  assert.equal((html.match(/<h4[^>]*>Key ideas</g) ?? []).length, 1)
  assert.equal((html.match(/data-infographic-section="key ideas"/g) ?? []).length, 1)
  assert.match(html, /knowledge-infographic/)
  assert.match(html, /Stated flow: Conversion system/)
  assert.match(html, /Traffic/); assert.match(html, /Offer/); assert.match(html, /Conversion/)
})

test('all nine modes route to exactly one active visualization, with Normal children exclusive', () => {
  const process = api.explanationFromGroups('process', 'Tutorial', 'Summary', {
    'Action items': [{ heading: 'Step 1: Prepare' }, { heading: 'Step 2: Run' }],
  })
  const fixtures = { comparison: api.comparisonExplanation(comparison()), process }
  const expected = { normal: 'NORMAL_PROSE_ONLY', simple: 'Quick view', framework: 'knowledge-framework',
    concept_map: 'knowledge-map', timeline: 'knowledge-timeline', comparison: 'knowledge-comparison',
    process: 'knowledge-process', cards: 'knowledge-card', infographic: 'knowledge-infographic' }
  for (const [mode, marker] of Object.entries(expected)) {
    const { html, normalRenders } = api.renderWithNormalProbe(fixtures[mode] ?? video(), mode)
    assert.equal((html.match(/data-visualization=/g) ?? []).length, 1, mode)
    assert.ok(html.includes(`data-visualization="${mode}"`), mode)
    assert.ok(html.includes(marker), `${mode} needs its own presentation`)
    assert.equal(normalRenders, mode === 'normal' ? 1 : 0, mode)
    if (mode !== 'normal') assert.doesNotMatch(html, /NORMAL_PROSE_ONLY/)
    if (mode !== 'cards') assert.doesNotMatch(html, /<details|<summary/, mode)
  }
})

test('Infographic preserves clickable original caption timestamps and compact highlights', () => {
  const data = api.explanationFromGroups(source.videoId, source.title, 'Summary.', {
    'Key ideas': [{ heading: 'Offer', timestamp: 8 }],
    Highlights: [{ heading: 'Measure conversions', body: 'Measure outcomes. A longer discussion follows.', timestamp: 60 }],
  }, { segments })
  const html = api.render(data, 'infographic', { source, tabId: 1, videoId: source.videoId })
  assert.match(html, /<button[^>]+aria-label="Open source reference: 0:07"[^>]*>0:07<\/button>/)
  assert.match(html, /<button[^>]+aria-label="Open source reference: 1:00"[^>]*>1:00<\/button>/)
  assert.doesNotMatch(html, /Open source reference: 0:08/)
  assert.match(html, /infographic-moment/)
  assert.match(html, />Measure outcomes\.<\/p>/)
})

test('Infographic merges equivalent section names and omits empty groups', () => {
  const data = video()
  data.nodes = data.nodes.filter((n) => n.group === 'Source' || n.group === 'Key ideas')
  data.nodes.push({ id: 'n-extra', group: 'key ideas', label: 'Measure conversions', referenceId: 'analysis' })
  data.edges = data.nodes.filter((n) => n.id !== 'source').map((n) => ({ from: 'source', to: n.id, label: 'Includes' }))
  const html = api.render(data, 'infographic')
  assert.equal((html.match(/<h4[^>]*>Key ideas</g) ?? []).length, 1)
  assert.doesNotMatch(html, /data-infographic-section="frameworks"|data-infographic-section="action items"/)
  assert.match(html, /Measure conversions/)
})

test('empty insights never become infographic blocks', () => {
  const data = api.explanationFromGroups('empty', 'Source', 'Summary.', {
    'Key ideas': [{ heading: '  ', body: 'No title' }, { heading: 'Real idea', body: '  ' }],
    Frameworks: [], 'Action items': [],
  })
  const html = api.render(data, 'infographic')
  assert.equal((html.match(/class="infographic-block"/g) ?? []).length, 1)
  assert.doesNotMatch(html, /No title|Framework \/ Flow|Action items/)
})

test('Infographic retains real article, X and product references without inventing links', () => {
  const article = api.explanationFromGroups('article', 'Article', 'Summary', { Arguments: [{ heading: 'Evidence', section: 'Evidence' }] },
    { article: { sections: [{ heading: 'Evidence', text: 'Evidence', anchorId: 'evidence' }] } })
  assert.match(api.render(article, 'infographic', { source: { type: 'article', title: 'Article', url: 'https://example.com/article' }, tabId: 1 }), /<button[^>]+aria-label="Open source reference: Evidence"/)
  const thread = api.threadExplanation('x', 'Thread', 'Summary', {}, { rootPostId: '12345', posts: [{ id: '12345', text: 'First' }, { id: '12346', text: 'Second' }], isThread: true, partial: true })
  assert.match(api.render(thread, 'infographic', { source: { type: 'x', title: 'Thread', url: 'https://x.com/user/status/12345' }, tabId: 1 }), /<button[^>]+aria-label="Open source reference: Post 2"/)
  const product = api.explanationFromGroups('product', 'Product', 'Summary', { Specifications: [{ heading: 'Weight', body: '200 g' }] },
    { product: { specifications: [{ name: 'Weight', value: '200 g' }] } })
  assert.match(api.render(product, 'infographic', { onReference() {} }), /<button[^>]+aria-label="Open source reference: Product fact: Weight: 200 g"/)
})

test('Infographic markup and styles stay stacked and bounded for a narrow sidebar', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8')
  const html = api.render(video(), 'infographic')
  assert.doesNotMatch(html, /<table|<svg|grid-template-columns|width=/)
  assert.match(css, /\.knowledge-infographic\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(css, /\.infographic-block-content\s*\{[^}]*min-width: 0/)
  assert.match(css, /\.knowledge-infographic h5\s*\{[^}]*overflow-wrap: anywhere/)
  assert.match(css, /\.infographic-reference\s*\{[^}]*flex-wrap: wrap/)
})
