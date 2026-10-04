import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const outputUrl = new URL('./.ui-test-bundle.mjs', import.meta.url)
await build({ stdin: { contents: `
  import React from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import { sourcePresentation } from './src/components/sourcePresentation.ts'
  import { currentSourcePage } from './src/app/currentSource.ts'
  import { prepareProductDisplay } from './src/components/productDisplay.ts'
  import { filterSavedInsights } from './src/components/savedPresentation.ts'
  import QuickActions from './src/components/QuickActions.tsx'
  import AnalysisSection from './src/components/AnalysisSection.tsx'
  export { sourcePresentation, currentSourcePage, prepareProductDisplay, filterSavedInsights }
  export const renderActions = (shopping) => renderToStaticMarkup(React.createElement(QuickActions,
    { onSummarize() {}, onSave() {}, onAsk() {}, onApply() {},
      ...(shopping ? { onCompare() {}, onAlternatives() {}, onTrack() {}, shoppingTool: 'compare' } : {}) }))
  export const renderSection = (count) => renderToStaticMarkup(React.createElement(AnalysisSection,
    { title: 'Key ideas', count }, React.createElement('p', null, 'An insight')))
`, resolveDir: process.cwd(), sourcefile: 'ui-test-entry.tsx' }, bundle: true,
  external: ['react', 'react-dom/server'], outfile: fileURLToPath(outputUrl),
  format: 'esm', platform: 'node' })
let ui
try { ui = await import(outputUrl.href) } finally { await unlink(outputUrl).catch(() => {}) }

test('source presentation changes with the active page and does not show stale page content', () => {
  const youtube = { status: 'connected', pageType: 'youtube_video', title: 'Video tab',
    url: 'https://www.youtube.com/watch?v=abc', hostname: 'youtube.com' }
  const source = ui.sourcePresentation(youtube, { url: youtube.url, youtube: { channel: 'Creator', title: 'Video title' } })
  assert.deepEqual(source, { kind: 'YouTube video', title: 'Video title', detail: 'Creator' })
  const article = { status: 'connected', pageType: 'article', title: 'New article',
    url: 'https://example.com/story', hostname: 'example.com' }
  assert.deepEqual(ui.sourcePresentation(article, { url: youtube.url, youtube: { title: 'Stale video' } }),
    { kind: 'Article', title: 'New article', detail: 'example.com' })
  assert.equal(ui.sourcePresentation({ status: 'unavailable', pageType: 'unsupported', title: '', url: '', hostname: '' }).title,
    'Page unavailable')
})

test('page refinement uses only content from the active URL', () => {
  const page = { status: 'connected', pageType: 'generic_webpage', title: 'Current product',
    url: 'https://shop.example/current', hostname: 'shop.example' }
  const oldContent = { status: 'ready', content: { url: 'https://shop.example/previous',
    shopping: { kind: 'ecommerce_product' } } }
  assert.deepEqual(ui.currentSourcePage(page, oldContent), page)
  assert.equal(ui.currentSourcePage(page, { ...oldContent,
    content: { ...oldContent.content, url: page.url } }).pageType, 'ecommerce_product')
})

test('contextual shopping actions only render for a product', () => {
  const regular = ui.renderActions(false)
  const shopping = ui.renderActions(true)
  assert.match(regular, /Understand/)
  assert.match(regular, /Focus Ask Aristotle input/)
  assert.doesNotMatch(regular, /Alternatives/)
  assert.match(shopping, /Compare/)
  assert.match(shopping, /Alternatives/)
  assert.match(shopping, /Track/)
  assert.match(shopping, /aria-current="true"/)
})

test('empty analysis sections and blank product insights are hidden', () => {
  assert.equal(ui.renderSection(0), '')
  assert.match(ui.renderSection(2), /Key ideas/)
  const display = ui.prepareProductDisplay({ overview: '  A useful  overview ',
    strengths: [{ title: '  Clear sound ', explanation: ' Good detail ' },
      { title: 'clear sound', explanation: 'Duplicate' }, { title: ' ', explanation: 'Blank' }],
    considerations: [], bestFor: ['Commuting', ' commuting '], notIdealFor: [],
    keySpecifications: [], valueNotes: [], questionsBeforeBuying: [' ', 'Check fit'] })
  assert.equal(display.overview, 'A useful overview')
  assert.deepEqual(display.strengths, [{ heading: 'Clear sound', body: 'Good detail' }])
  assert.deepEqual(display.bestFor, [{ heading: 'Commuting' }])
  assert.deepEqual(display.questionsBeforeBuying, [{ heading: 'Check fit' }])
})

test('saved search matches title, content, and source without changing saved items', () => {
  const insights = [{ title: 'Price finding', content: 'Dropped to 100', source: { title: 'Headphones', url: 'https://store.test/item' } },
    { title: 'Key idea', content: 'Focus on users', source: { title: 'Talk', url: 'https://youtube.com/watch?v=x' } }]
  assert.equal(ui.filterSavedInsights(insights, 'users').length, 1)
  assert.equal(ui.filterSavedInsights(insights, 'STORE.TEST').length, 1)
  assert.equal(ui.filterSavedInsights(insights, '').length, 2)
})
