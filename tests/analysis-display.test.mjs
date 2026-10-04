import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/components/analysisDisplay.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
const { prepareAnalysisDisplay } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
)

test('analysis display removes blank and repeated insights before counting sections', () => {
  const display = prepareAnalysisDisplay({
    tldr: '  A concise   summary.  ',
    keyIdeas: [
      { title: '  Focus on users ', explanation: ' A useful   idea ', timestamp: 7 },
      { title: 'focus on users!', explanation: 'A duplicate', timestamp: 9 },
      { title: 'Missing explanation', explanation: '  ' },
      { title: '  ', explanation: 'Orphaned text' },
    ],
    frameworks: [{ name: ' ', explanation: 'Empty card' }],
    claims: [
      { claim: 'A supported claim', context: '   ', timestamp: 0 },
      { claim: '', context: 'Orphaned context' },
    ],
    actionItems: [{ action: 'Take notes', reason: '' }],
    highlights: [{ title: ' A moment ', explanation: ' Important ', timestamp: 761 }],
  })

  assert.equal(display.tldr, 'A concise summary.')
  assert.deepEqual(display.keyIdeas, [{ heading: 'Focus on users', body: 'A useful idea', timestamp: 7 }])
  assert.deepEqual(display.frameworks, [])
  assert.deepEqual(display.claims, [{ heading: 'A supported claim', timestamp: 0 }])
  assert.deepEqual(display.actionItems, [{ heading: 'Take notes' }])
  assert.deepEqual(display.highlights, [{ heading: 'A moment', body: 'Important', timestamp: 761 }])
})
