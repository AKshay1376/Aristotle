import assert from 'node:assert/strict'
import { test } from 'node:test'
import { unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const output = new URL('./.command-palette-ui-bundle.mjs',import.meta.url)
await build({ stdin: { sourcefile:'command-ui-entry.tsx',resolveDir:process.cwd(),contents:`
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CommandPalette from './src/components/CommandPalette'
const state = {sourceKind:'youtube',sourceReady:true,hasSelection:false,hasTemporaryContext:false,
 hasProject:false,projectCount:0,hasAnalysis:true,hasTimeline:true,hasFramework:false,hasClaims:false,
 productReady:false,contextCount:2,workspaceMode:'compact'}
const actions = new Proxy({}, {get:() => () => {throw Error('render executed a command')}})
export const render = open => renderToStaticMarkup(React.createElement(CommandPalette,
 {open,state,actions,projects:[],onSwitchProject(){},onTheme(){},onGlass(){},onAsk(){},onClose(){}}))
` },bundle:true,outfile:fileURLToPath(output),format:'esm',platform:'node',external:['react','react-dom/server'] })
let api
try { api=await import(output.href) } finally { await unlink(output).catch(()=>{}) }

test('closed palette renders no dialog and open palette renders one accessible themed dialog', () => {
  assert.equal(api.render(false),'')
  const html=api.render(true)
  assert.equal((html.match(/role="dialog"/g)??[]).length,1)
  assert.match(html,/aria-label="Aristotle Command Palette"/)
  assert.match(html,/role="combobox"/)
  assert.match(html,/glass-strong material-reflection/)
  assert.match(html,/Context 2/)
  assert.match(html,/Understand video/)
  assert.match(html,/Show Timeline/)
  assert.doesNotMatch(html,/Compare product/)
  assert.match(html,/↑ ↓ navigate · Enter run · Esc close/)
})
