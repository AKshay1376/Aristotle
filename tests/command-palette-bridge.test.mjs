import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const result = await build({ entryPoints: ['extension/sidePanel.ts'], bundle: true, write: false,
  platform: 'browser', format: 'esm' })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
const tab = { id: 7, windowId: 2, url: 'https://example.com/article' }

test('palette shortcut addresses the existing top-level host without an AI request or new root', async () => {
  const messages = [], injections = []
  globalThis.chrome = { tabs: { async sendMessage(id, message, options) {
    messages.push({id,message,options}); return {ok:true}
  } }, scripting: { async executeScript(options) { injections.push(options) } },
  sidePanel: { async open() { throw new Error('Unexpected panel open') } } }
  await api.openCommandPalette(tab)
  assert.deepEqual(messages,[{id:7,message:{type:'ARISTOTLE_WORKSPACE_COMMAND_PALETTE'},options:{frameId:0}}])
  assert.deepEqual(injections,[])
})

test('shortcut injects packaged content script once only when an existing tab lacks a receiver', async () => {
  let sends=0, injections=0
  globalThis.chrome = { tabs: { async sendMessage() {
    sends++
    if (sends===1) throw new Error('Could not establish connection. Receiving end does not exist.')
    return {ok:true}
  } }, scripting: { async executeScript({target,files}) {
    injections++; assert.deepEqual(target,{tabId:7}); assert.deepEqual(files,['contentScript.js'])
  } }, sidePanel: { async open() {} } }
  await api.openCommandPalette(tab)
  assert.equal(sends,2); assert.equal(injections,1)
})

test('protected pages use the existing side panel fallback', async () => {
  let opened=0, sent=0
  globalThis.chrome = { tabs: { async sendMessage() { sent++ } },
    sidePanel: { async open({windowId}) { opened++; assert.equal(windowId,2) } } }
  await api.openCommandPalette({ ...tab,url:'chrome://extensions' })
  assert.equal(opened,1); assert.equal(sent,0)
})
