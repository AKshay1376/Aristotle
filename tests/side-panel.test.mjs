import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

const bundle = await build({ entryPoints: ['extension/sidePanel.ts'], bundle: true,
  write: false, format: 'esm', platform: 'node' })
const { installSidePanel, closeFallbackPanel } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

function fixture(t, failure) {
  const previous = globalThis.chrome, previousError = console.error
  const behavior = [], opens = [], errors = [], messages = [], injections = []; let command, action
  globalThis.chrome = {
    sidePanel: {
      async setPanelBehavior(options) { behavior.push(options) },
      open(options) { opens.push(options); return failure ? Promise.reject(failure) : Promise.resolve() },
    },
    commands: { onCommand: { addListener(listener) { assert.equal(command, undefined); command = listener } } },
    action: { onClicked: { addListener(fn) { assert.equal(action, undefined); action = fn } },
      async setBadgeText() {}, async setTitle() {} },
    scripting: { async executeScript(options) { injections.push(options) } },
    tabs: { async sendMessage(id, message, options) { messages.push({ id, message, options }); return { ok: true } },
      onUpdated: { addListener() {} }, onRemoved: { addListener() {} } },
    get storage() { throw Error('Opening a side panel must not reset application state') },
  }
  console.error = (...args) => errors.push(args)
  t.after(() => { globalThis.chrome = previous; console.error = previousError })
  installSidePanel()
  return { behavior, opens, errors, messages, injections, action: (...args) => action(...args), command: (...args) => command(...args) }
}

test('native auto-open is disabled once and supported toolbar toggles only the existing page host', async t => {
  const f = fixture(t)
  await Promise.resolve()
  assert.deepEqual(f.behavior, [{ openPanelOnActionClick: false }])
  f.action({ id: 1, windowId: 5, url: 'https://example.com' })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(f.messages, [{ id: 1, message: { type: 'ARISTOTLE_WORKSPACE_TOGGLE' }, options: { frameId: 0 } }])
  assert.deepEqual(f.injections, [])
  assert.deepEqual(f.opens, [])
  assert.deepEqual(f.errors, [])
})

test('fallback shortcut keeps a synchronous window-panel gesture; toggle falls back immediately on protected pages', async t => {
  const f = fixture(t)
  for (const url of ['https://youtube.com/watch?v=KU9wIGeXD9U', 'https://example.com/article',
    'https://amazon.in/dp/B012345678', 'chrome://extensions']) {
    f.command('toggle-aristotle', { id: 1, windowId: 5, url })
    f.command('open-side-panel', { id: 2, windowId: 5, url })
  }
  // Calls occur synchronously while the Chrome user gesture is still active.
  assert.equal(f.opens.length, 5)
  assert.equal(f.messages.some(entry => entry.message.type === 'ARISTOTLE_WORKSPACE_HIDE'), false,
    'opening or closing native fallback cannot mutate the floating state')
  assert.ok(f.opens.every(options => Object.keys(options).length === 1 && options.windowId === 5))
  f.command('unrelated-command', { windowId: 5 }); f.command('open-side-panel')
  assert.equal(f.opens.length, 5)
})

test('side panel failures remain visible instead of launching a fallback popup', async t => {
  const failure = Error('Chrome rejected the panel gesture'), f = fixture(t, failure)
  f.command('open-side-panel', { windowId: 5 })
  await Promise.resolve()
  assert.equal(f.errors.length, 1)
  assert.equal(f.errors[0][1], failure)
})

test('manifest retains fallback and extraction; both entries share the App without a competing popup', async () => {
  const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'))
  assert.equal(manifest.action.default_title, 'Toggle Aristotle')
  assert.equal(manifest.action.default_popup, undefined)
  assert.equal(manifest.side_panel.default_path, 'index.html')
  assert.ok(manifest.icons['128']); assert.ok(manifest.permissions.includes('sidePanel'))
  assert.equal(manifest.web_accessible_resources, undefined)
  assert.deepEqual(manifest.content_scripts[0].js, ['contentScript.js'])
  const config = await readFile('vite.config.ts', 'utf8'), content = await readFile('src/content/contentScript.ts', 'utf8')
  assert.match(config, /floating\.html/)
  assert.doesNotMatch(config, /popup\.html/)
  assert.match(content, /mountFloatingWorkspace/)
  assert.doesNotMatch(content, /createRoot/)
  assert.match(await readFile('src/workspace/main.tsx', 'utf8'), /<App hostTabId=/)
  assert.match(content, /ATREUS_EXTRACT_PAGE/)
})

test('protected pages and Chrome Web Store open fallback synchronously without injecting', t => {
  const f = fixture(t)
  for (const url of ['chrome://settings','chrome://extensions','chrome-extension://other/page.html',
    'https://chromewebstore.google.com/detail/test','https://chrome.google.com/webstore/detail/test']) {
    f.action({id:7,windowId:5,url})
    assert.equal(f.opens.length, ['chrome://settings','chrome://extensions','chrome-extension://other/page.html',
      'https://chromewebstore.google.com/detail/test','https://chrome.google.com/webstore/detail/test'].indexOf(url)+1)
  }
  assert.equal(f.messages.length,0); assert.equal(f.injections.length,0)
})
test('missing receivers inject packaged content script; blocked supported pages never open native panel', async t => {
  const f = fixture(t), flush = () => new Promise(resolve => setImmediate(resolve))
  let attempts = 0
  globalThis.chrome.tabs.sendMessage = async () => {
    if (++attempts === 1) throw Error('Could not establish connection. Receiving end does not exist.')
    return {ok:true}
  }
  f.action({id:7,windowId:5,url:'https://example.com'})
  await flush()
  assert.equal(attempts,2)
  assert.deepEqual(f.injections,[{target:{tabId:7},files:['contentScript.js']}])
  assert.equal(f.opens.length,0)
  globalThis.chrome.tabs.sendMessage = async () => { throw Error('Could not establish connection. Receiving end does not exist.') }
  globalThis.chrome.scripting.executeScript = async () => { throw Error('Cannot access this page') }
  f.action({id:8,windowId:5,url:'https://example.com/blocked'}); await flush()
  assert.equal(f.opens.length,0, 'no attempt to open a panel after losing the gesture')
  assert.equal(f.errors.length,1)
  f.action({id:8,windowId:5,url:'https://example.com/blocked'})
  await flush()
  assert.equal(f.opens.length,0, 'toolbar continues to target the floating workspace')
})
test('floating opening can close an existing native fallback on newer Chrome without dropping older Chrome support', async t => {
  fixture(t)
  const closes = []
  await closeFallbackPanel(5)
  globalThis.chrome.sidePanel.close = async options => closes.push(options)
  await closeFallbackPanel(5)
  assert.deepEqual(closes,[{windowId:5}])
})

// Exercise the actual active-source hook without a browser or an extra React test dependency.
const hookBundle = await build({ entryPoints: ['src/hooks/useCurrentPage.ts'], bundle: true,
  write: false, format: 'esm', platform: 'node', plugins: [{ name: 'effect-fixture', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'effect-fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'effect-fixture' }, () => ({ contents:
      'export const useEffect = fn => globalThis.__panelHook.effect = fn; export const useState = initial => [initial, value => globalThis.__panelHook.page = value];' }))
  } }] })
const { useCurrentPage } = await import(`data:text/javascript;base64,${Buffer.from(hookBundle.outputFiles[0].text).toString('base64')}`)

test('side panel restores its current source on mount, follows SPA/tab/reload changes and cleans up listeners', async t => {
  const previous = globalThis.chrome, previousHook = globalThis.__panelHook
  const listeners = {}, extensionId = 'a'.repeat(32)
  const event = name => ({ addListener(fn) { listeners[name] = fn }, removeListener(fn) { if (listeners[name] === fn) delete listeners[name] } })
  let tab = { id: 1, windowId: 5, active: true, status: 'complete', title: 'Video A',
    url: 'https://www.youtube.com/watch?v=KU9wIGeXD9U', favIconUrl: 'https://youtube.com/favicon.ico' }
  globalThis.__panelHook = {}
  globalThis.chrome = { runtime: { id: extensionId, onMessage: event('notice') },
    windows: { async getCurrent() { return { id: 5 } } },
    tabs: { async query(options) { assert.deepEqual(options, { active: true, windowId: 5 }); return [tab] },
      onActivated: event('activated'), onUpdated: event('updated'), onRemoved: event('removed') },
    scripting: { async executeScript() { return [{ result: { ogArticle: true, articleChars: 600,
      mainChars: 600, articleParagraphs: 3, mainParagraphs: 3, mainHeadings: 1 } }] } } }
  t.after(() => { globalThis.chrome = previous; globalThis.__panelHook = previousHook })
  const flush = () => new Promise(resolve => setImmediate(resolve))
  useCurrentPage(); const cleanup = globalThis.__panelHook.effect(); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Video A')
  assert.equal(globalThis.__panelHook.page.pageType, 'youtube_video')
  tab = { ...tab, title: 'Video B', url: 'https://www.youtube.com/watch?v=OMVT9_gE0bk' }
  listeners.notice({ type: 'ATREUS_CONTENT_CHANGED' }, { id: extensionId, tab: { id: 1, windowId: 5 } }); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Video B')
  tab = { ...tab, id: 2, title: 'Article', url: 'https://example.com/blog/article' }
  listeners.activated({ tabId: 2, windowId: 5 }); await flush()
  assert.equal(globalThis.__panelHook.page.pageType, 'article')
  tab = { ...tab, id: 3, title: 'Product', url: 'https://www.amazon.in/dp/B012345678' }
  listeners.activated({ tabId: 3, windowId: 5 }); await flush()
  assert.equal(globalThis.__panelHook.page.hostname, 'amazon.in')
  tab = { ...tab, title: 'Product reloaded' }
  listeners.updated(3, { status: 'complete' }, tab); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Product reloaded')
  cleanup(); assert.deepEqual(Object.keys(listeners), [])
  // Chrome can unload the document when closed: a fresh mount reads the live tab again.
  useCurrentPage(); const reopenCleanup = globalThis.__panelHook.effect(); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Product reloaded')
  tab = { ...tab, url: 'chrome://extensions' }
  listeners.activated({ tabId: 3, windowId: 5 }); await flush()
  assert.equal(globalThis.__panelHook.page.status, 'unavailable')
  reopenCleanup()
})

test('floating current-source hook stays bound to its host tab, follows SPA notices, and ignores other tabs', async t => {
  const previous = globalThis.chrome, previousHook = globalThis.__panelHook
  const listeners = {}, extensionId = 'a'.repeat(32)
  const event = name => ({ addListener(fn) { listeners[name] = fn }, removeListener(fn) { if (listeners[name] === fn) delete listeners[name] } })
  let reads = 0, tab = { id: 7, windowId: 5, active: false, status: 'complete', title: 'Video A',
    url: 'https://www.youtube.com/watch?v=KU9wIGeXD9U' }
  globalThis.__panelHook = {}
  globalThis.chrome = { runtime: { id: extensionId, onMessage: event('notice') },
    windows: { getCurrent() { throw Error('Floating source never queries the focused window') } },
    tabs: { async get(id) { assert.equal(id, 7); reads++; return tab },
      query() { throw Error('Floating source never follows another active tab') },
      onActivated: event('activated'), onUpdated: event('updated'), onRemoved: event('removed') } }
  t.after(() => { globalThis.chrome = previous; globalThis.__panelHook = previousHook })
  const flush = () => new Promise(resolve => setImmediate(resolve))
  useCurrentPage(7); const cleanup = globalThis.__panelHook.effect(); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Video A')
  listeners.activated({ tabId: 8, windowId: 5 })
  listeners.notice({ type: 'ATREUS_CONTENT_CHANGED' }, { id: extensionId, tab: { id: 8, windowId: 5 } })
  listeners.updated(8, { url: 'https://example.com' }, { id: 8, active: true, windowId: 5 })
  await flush(); assert.equal(reads, 1)
  tab = { ...tab, title: 'Video B', url: 'https://www.youtube.com/watch?v=OMVT9_gE0bk' }
  listeners.notice({ type: 'ATREUS_CONTENT_CHANGED' }, { id: extensionId, tab: { id: 7, windowId: 5 } }); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Video B')
  tab = { ...tab, title: 'Video B reloaded' }
  listeners.updated(7, { status: 'complete' }, tab); await flush()
  assert.equal(globalThis.__panelHook.page.title, 'Video B reloaded')
  cleanup(); assert.deepEqual(Object.keys(listeners), [])
})
