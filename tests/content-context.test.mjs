import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const helperBundle = await build({ entryPoints: ['src/content/extensionContext.ts'], bundle: true,
  write: false, format: 'esm', platform: 'node' })
const { createExtensionContextGuard } = await import(`data:text/javascript;base64,${
  Buffer.from(helperBundle.outputFiles[0].text).toString('base64')}`)
const cacheBundle = await build({ entryPoints: ['src/content/extractionCache.ts'], bundle: true,
  write: false, format: 'esm', platform: 'node' })
const { createExtractionCache } = await import(`data:text/javascript;base64,${
  Buffer.from(cacheBundle.outputFiles[0].text).toString('base64')}`)

test('duplicate extraction requests reuse one DOM read until source or DOM changes', () => {
  let reads = 0
  const cache = createExtractionCache(() => ({ value: ++reads }))
  assert.equal(cache.read('https://example.com/a', 'A').value, 1)
  assert.equal(cache.read('https://example.com/a', 'A').value, 1)
  assert.equal(reads, 1)
  cache.invalidate()
  assert.equal(cache.read('https://example.com/a', 'A').value, 2)
  assert.equal(cache.read('https://example.com/b', 'A').value, 3)
  assert.equal(cache.read('https://example.com/b', 'B').value, 4)
})

test('a valid content script sends a runtime message', async () => {
  const sent = []
  const guard = createExtensionContextGuard({ id: 'atreus', async sendMessage(message) { sent.push(message) } }, () => {})
  assert.equal(await guard.sendMessage({ type: 'ATREUS_CONTENT_READY' }), true)
  assert.deepEqual(sent, [{ type: 'ATREUS_CONTENT_READY' }])
  assert.equal(guard.isValid(), true)
})

test('synchronous context invalidation cleans up once and prevents repeated runtime calls', async () => {
  let calls = 0, cleanups = 0
  const guard = createExtensionContextGuard({ id: 'atreus', sendMessage() {
    calls++
    throw new Error('Extension context invalidated.')
  } }, () => { cleanups++ })
  assert.equal(await guard.sendMessage({ type: 'ATREUS_CONTENT_CHANGED' }), false)
  assert.equal(await guard.sendMessage({ type: 'ATREUS_CONTENT_CHANGED' }), false)
  assert.equal(calls, 1)
  assert.equal(cleanups, 1)
  assert.equal(guard.isValid(), false)
})

test('asynchronous invalidation is quiet; unrelated failures still surface', async () => {
  let cleaned = 0
  const invalid = createExtensionContextGuard({ id: 'atreus', async sendMessage() {
    throw new Error('Extension context invalidated.')
  } }, () => { cleaned++ })
  assert.equal(await invalid.sendMessage({ type: 'change' }), false)
  assert.equal(cleaned, 1)

  const unrelated = createExtensionContextGuard({ id: 'atreus', async sendMessage() {
    throw new Error('A genuine Aristotle failure')
  } }, () => { cleaned++ })
  await assert.rejects(unrelated.sendMessage({ type: 'change' }), /genuine Aristotle failure/)
  assert.equal(unrelated.isValid(), true)
  assert.equal(cleaned, 1)
})

test('content-script observer and pending timer stop after extension context invalidation', async () => {
  const script = await build({ entryPoints: ['src/content/contentScript.ts'], bundle: true,
    write: false, format: 'iife', platform: 'browser', define: { 'import.meta.env': '{"DEV":false}' }, plugins: [{
      name: 'isolated-extraction-fixture', setup(builder) {
        builder.onResolve({ filter: /mountFloatingWorkspace$/ }, () => ({ path: 'workspace', namespace: 'fixture' }))
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents: 'export function mountFloatingWorkspace() { return undefined }' }))
      }
    }] })
  const timers = new Map()
  const listeners = new Map()
  let nextTimer = 0, observer, notifications = 0, removals = 0
  const intervals = new Map(), windowListeners = new Map(), window = {
    addEventListener(name, fn) { windowListeners.set(name, fn) },
    removeEventListener(name, fn) { if (windowListeners.get(name) === fn) windowListeners.delete(name) },
  }; window.top = window
  const runtimeListeners = new Set()
  const runtime = {
    id: 'atreus',
    getURL: path => `chrome-extension://atreus/${path}`,
    onMessage: { addListener(listener) { runtimeListeners.add(listener) },
      removeListener(listener) { runtimeListeners.delete(listener); removals++ } },
    async sendMessage() {
      notifications++
      if (notifications > 1) throw new Error('Extension context invalidated.')
    },
  }
  const body = { textContent: 'Before' }
  const document = {
    body, documentElement: {}, title: 'Test page',
    querySelector() { return body }, querySelectorAll() { return [] },
    addEventListener(name, listener) { listeners.set(name, listener) },
    removeEventListener(name, listener) { if (listeners.get(name) === listener) listeners.delete(name) },
  }
  class FakeObserver {
    constructor(callback) { this.callback = callback; observer = this; this.disconnected = false }
    observe() {}
    disconnect() { this.disconnected = true }
  }
  runInNewContext(script.outputFiles[0].text, {
    chrome: { runtime }, document, location: { href: 'https://example.com' }, MutationObserver: FakeObserver,
    URL, window,
    setInterval(callback) { const id = ++nextTimer; intervals.set(id, callback); return id },
    clearInterval(id) { intervals.delete(id) },
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id },
    clearTimeout(id) { timers.delete(id) }, console,
  })
  await Promise.resolve()
  assert.equal(notifications, 1)
  assert.equal(observer.disconnected, false)
  assert.equal(intervals.size, 0, 'context detection does not continuously poll')
  assert.equal(windowListeners.size, 4, 'passive lifecycle and input probes detect invalid contexts')
  const runtimeListener = [...runtimeListeners][0]
  let responses = 0
  const respond = () => { responses++ }
  runtimeListener({ type: 'ATREUS_EXTRACT_PAGE' }, { id: 'different-extension', url: 'chrome-extension://different-extension/index.html' }, respond)
  runtimeListener({ type: 'ATREUS_EXTRACT_PAGE' }, { id: 'atreus', url: 'https://hostile.example/' }, respond)
  runtimeListener({ type: 'ATREUS_PRICE_ALERTS_READY' }, { id: 'atreus', url: 'chrome-extension://atreus/index.html' }, respond)
  assert.equal(responses, 0, 'untrusted or unrelated messages must not trigger extraction')
  runtimeListener({ type: 'ATREUS_EXTRACT_PAGE' }, { id: 'atreus', url: 'chrome-extension://atreus/index.html' }, respond)
  assert.equal(responses, 1)
  const aristotleRoot = { nodeType: 1, closest(selector) { return selector.includes('#aristotle-root') ? this : null } }
  observer.callback([{ target: aristotleRoot, type: 'attributes' }])
  observer.callback([{ target: { nodeType: 1, closest() { return null } }, type: 'childList', addedNodes: [aristotleRoot], removedNodes: [] }])
  listeners.get('change')({ target: aristotleRoot })
  assert.equal(timers.size, 0, 'floating UI mutations must not schedule source extraction')
  assert.equal(notifications, 1, 'floating UI controls must not emit a source change')
  observer.callback([{ target: { nodeType: 1, closest() { return {} } } }])
  assert.equal(timers.size, 0, 'player-only mutation must not schedule a full source scan')
  body.textContent = 'After'
  observer.callback([{ target: { nodeType: 1, closest() { return null } } }])
  const callback = [...timers.values()][0]
  timers.clear()
  callback()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(notifications, 2)
  assert.equal(observer.disconnected, true)
  assert.equal(removals, 1)
  assert.equal(runtimeListeners.size, 0)
  assert.equal(listeners.size, 0)
  assert.equal(windowListeners.size, 0)
  assert.equal(intervals.size, 0, 'context invalidation stops idle polling too')
  observer.callback()
  assert.equal(timers.size, 0)
  assert.equal(notifications, 2)
})
