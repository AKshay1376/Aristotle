import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const output = new URL('./.multi-source-ui-bundle.mjs', import.meta.url)
await build({ stdin: { sourcefile: 'multi-source-ui-entry.tsx', resolveDir: process.cwd(), contents: `
  import React from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import MultiSourceAnswerView, { multiSourceVisualization } from './src/components/MultiSourceAnswerView'
  import KnowledgeExplanation from './src/components/KnowledgeExplanation'
  export const visualize = multiSourceVisualization
  export const render = answer => renderToStaticMarkup(React.createElement(MultiSourceAnswerView,
    {answer,messageId:'answer-1',onApply(){}}))
  export const renderMode = (answer, mode) => renderToStaticMarkup(React.createElement(KnowledgeExplanation,
    {data:multiSourceVisualization('answer-1',answer),initialMode:mode},React.createElement('p',null,'NORMAL_ONLY')))
` }, bundle: true, outfile: fileURLToPath(output), format: 'esm', platform: 'node', external: ['react', 'react-dom/server'] })
let api
try { api = await import(output.href) } finally { await unlink(output).catch(() => {}) }

const answer = { mode: 'compare', summary: 'The sources partly agree.',
  findings: [{status:'partial_agreement',claim:'Creative variety helps',explanation:'Both mention variety.',sourceIds:['video','saved']},
    {status:'disagreement',claim:'Budget timing differs',explanation:'The sources recommend different timing.',sourceIds:['video','saved']}],
  openQuestions:['Which was tested?'],actions:['Test both timings.'],
  sources:[{id:'video',title:'Video',kind:'current_source',url:'https://www.youtube.com/watch?v=KU9wIGeXD9U',timestampSeconds:763},
    {id:'saved',title:'Saved Insight',kind:'saved_insight',url:'https://example.com/article'}],
  coverage:{selected:3,used:2,usedSourceIds:['video','saved'],excludedSourceIds:['project'],unavailableSourceIds:[]} }

test('structured answer names agreement, disagreement, open questions, actions, and actual source coverage',()=>{
  const html=api.render(answer)
  assert.match(html,/Partial agreements/)
  assert.match(html,/Disagreements/)
  assert.match(html,/Open questions/)
  assert.match(html,/Used 2 of 3 selected sources/)
  assert.match(html,/Video · 12:43/)
  assert.match(html,/Apply synthesis to Project/)
  assert.doesNotMatch(html,/Sources: undefined/)
})

test('visual modes reuse attributed visualization without rendering normal prose underneath',()=>{
  const data=api.visualize('answer-1',answer)
  assert.equal(data.columns.length,2)
  assert.ok(data.nodes.some(node=>node.description?.includes('Sources: Video, Saved Insight')))
  const comparison=api.renderMode(answer,'comparison')
  const map=api.renderMode(answer,'concept_map')
  assert.match(comparison,/data-visualization="comparison"/)
  assert.match(map,/data-visualization="concept_map"/)
  assert.doesNotMatch(comparison,/NORMAL_ONLY/)
  assert.doesNotMatch(map,/NORMAL_ONLY/)
})

test('internally grounded synthesis does not offer Apply without a linked source',()=>{
  const internal={...answer,sources:answer.sources.map(({url,...source})=>source)}
  const html=api.render(internal)
  assert.match(html,/Apply needs a linked source/)
  assert.doesNotMatch(html,/>Apply synthesis to Project</)
})
