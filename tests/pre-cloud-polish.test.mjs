import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const output = new URL('./.pre-cloud-polish-bundle.mjs', import.meta.url)
await build({ stdin: { sourcefile:'pre-cloud-polish-entry.tsx', resolveDir:process.cwd(), contents:`
  import React from 'react'
  import {renderToStaticMarkup} from 'react-dom/server'
  import MemoryView from './src/components/MemoryView'
  import SettingsLauncher from './src/components/SettingsLauncher'
  export * from './src/ai/serverStatus'
  export const memory = (props) => renderToStaticMarkup(React.createElement(MemoryView,
    {projects:[],memoryStatus:'idle',...props}))
  export const settings = () => renderToStaticMarkup(React.createElement(SettingsLauncher))
` }, bundle:true, outfile:fileURLToPath(output), format:'esm', platform:'node',
  define: { 'import.meta.env': JSON.stringify({ DEV: true }) },
  external:['react','react-dom/server','@supabase/supabase-js'] })
let api
try { api=await import(output.href) } finally { await unlink(output).catch(()=>{}) }

test('offline status does not poll and concurrent Retry requests share one health check',async()=>{
  const original=globalThis.fetch
  let requests=0
  try {
    api.markLocalServerOffline()
    assert.equal(api.getLocalServerStatus(),'offline')
    globalThis.fetch=async()=>{requests++;throw new TypeError('Failed to fetch')}
    const [first,second]=await Promise.all([api.retryLocalServer(),api.retryLocalServer()])
    assert.equal(first,false);assert.equal(second,false)
    assert.equal(requests,1)
    assert.equal(api.getLocalServerStatus(),'offline')
    await new Promise(resolve=>setTimeout(resolve,25))
    assert.equal(requests,1)
    globalThis.fetch=async()=>{requests++;return new Response(JSON.stringify({ok:true,provider:'gemini',model:'placeholder'}),
      {status:200,headers:{'Content-Type':'application/json'}})}
    assert.equal(await api.retryLocalServer(),true)
    assert.equal(api.getLocalServerStatus(),'online')
    assert.equal(requests,2)
  } finally {globalThis.fetch=original}
})

test('Memory shows not configured, sign-in, and offline as distinct states',()=>{
  assert.match(api.memory({configured:false}),/Cloud Memory is not configured/)
  assert.match(api.memory({configured:true}),/Sign in to search synced knowledge/)
  assert.match(api.memory({configured:true,userId:'user-1',cloudStatus:'offline'}),/Cloud Memory is offline/)
})

test('initial Settings control has an accessible label without loading the editor',()=>{
  const html=api.settings()
  assert.match(html,/aria-label="Aristotle settings"/)
  assert.doesNotMatch(html,/AI providers|theme-swatches/)
})

test('optional surfaces load after the Current shell and only the active visualization mounts',async()=>{
  const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8')
  const settings=await readFile(new URL('../src/components/SettingsLauncher.tsx',import.meta.url),'utf8')
  for(const component of ['MemoryView','RecentsView','CommandPalette','ProductComparison','ProductTracking']){
    assert.match(app,new RegExp(`const ${component} = lazy\\(\\(\\) => import\\(`))
    assert.doesNotMatch(app,new RegExp(`^import ${component} from`,'m'))
  }
  assert.match(app,/const KnowledgeExplanation = lazy/)
  assert.match(app,/selectionVisual && selectedContext && <Suspense/)
  assert.match(settings,/lazy\(\(\) => import\('\.\/AISettings'\)\)/)
})
