import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { createContext, runInContext } from 'node:vm'
import { domFixture, walk } from './fixtures/workspaceDom.mjs'

const inlineCss = { name: 'inline-css', setup(builder) {
  builder.onResolve({ filter: /\.css\?inline$/ }, args => ({ path: resolve(args.resolveDir, args.path.split('?')[0]), namespace: 'inline-css' }))
  builder.onLoad({ filter: /.*/, namespace: 'inline-css' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }))
} }
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  export * from './src/workspace/layout'
  export * from './src/workspace/protocol'
  export * from './src/workspace/mountFloatingWorkspace'
  export * from './src/content/extensionContext'
  export * from './src/content/uiIsolation'
  export * from './extension/workspacePreferences'
  export * from './extension/floatingWorkspace'
  export * from './extension/sidePanel'
` }, bundle: true, write: false, platform: 'node', format: 'esm', plugins: [inlineCss] })
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const ticket = '12345678-1234-4123-8123-123456789abc', extensionId = 'a'.repeat(32)
const viewport = { width: 1280, height: 900 }
const flush = () => new Promise(resolve => setImmediate(resolve))
function fixture(t, preferences, deferred) {
  const dom = domFixture(), sent = []
  const previous = Object.fromEntries([...Object.keys(dom.globals), 'chrome'].map(key => [key, globalThis[key]]))
  Object.assign(globalThis, dom.globals, { chrome: { runtime: { id: extensionId, getURL: path => `chrome-extension://${extensionId}/${path}` } } })
  let valid = true
  const guard = { isValid: () => valid, run: fn => valid ? fn() : undefined, request: async message => {
    sent.push(message)
    if (message.type === 'ARISTOTLE_WORKSPACE_HELLO') return deferred ? await deferred :
      { ok: true, ticket, layout: preferences }
    return { ok: true }
  } }
  const workspace = api.mountFloatingWorkspace(guard)
  const host = dom.document.getElementById(api.FLOATING_ROOT_ID)
  const nodes = () => walk(host.shadowRoot)
  const control = label => nodes().find(n => n.attributes['aria-label'] === label)
  t.after(() => { workspace.destroy(); Object.assign(globalThis, previous) })
  return { ...dom, guard, workspace, host, control, sent, invalidate() { valid = false } }
}
test('one open Shadow root appears immediately with a keyboard launcher; reinjection creates no duplicate', async t => {
  let complete; const pending = new Promise(resolve => complete = resolve), f = fixture(t, undefined, pending)
  assert.equal(f.host.shadowRoot.mode, 'open')
  assert.equal(f.host.style['pointer-events'], 'none')
  assert.equal(f.host.dataset.mode, 'minimized')
  assert.equal(api.mountFloatingWorkspace(f.guard), undefined)
  assert.equal(walk(f.document.documentElement).filter(n => n.id === api.FLOATING_ROOT_ID).length, 1)
  const launcher = f.control('Open Aristotle. Drag or use arrow keys to move.')
  assert.equal(launcher.hidden, false); assert.equal(launcher.tagName, 'BUTTON')
  launcher.fire('click')
  assert.equal(f.host.dataset.mode, 'compact', 'shell opens before storage or services resolve')
  assert.equal(walk(f.host.shadowRoot).filter(n => n.tagName === 'IFRAME').length, 0)
  complete({ ok: true, ticket }); await flush()
  assert.equal(f.host.dataset.mode, 'compact', 'late preferences cannot reverse the user click')
  const frames = walk(f.host.shadowRoot).filter(n => n.tagName === 'IFRAME')
  assert.equal(frames.length, 1)
  assert.equal(frames[0].src, `chrome-extension://${extensionId}/floating.html?ticket=${ticket}`)
  assert.equal(frames[0].referrerPolicy, 'no-referrer')
  assert.equal(f.document.activeElement, f.document.body, 'opening never steals focus')
})
test('compact, expanded, minimize and hide preserve one lazy private frame and current geometry', async t => {
  const f = fixture(t); await flush()
  f.workspace.toggle()
  assert.equal(f.workspace.state().width, 420); assert.equal(f.workspace.state().height, 640)
  f.control('Expand Aristotle').fire('click')
  assert.equal(f.host.dataset.mode, 'expanded')
  assert.equal(f.workspace.state().width, 520); assert.equal(f.workspace.state().height, 760)
  assert.equal(f.control('Resize Aristotle. Use arrow keys.').hidden, false)
  const before = f.workspace.state()
  f.workspace.minimize(); assert.equal(f.host.dataset.mode, 'minimized')
  assert.equal(f.control('Open Aristotle. Drag or use arrow keys to move.').hidden, false)
  f.workspace.toggle(); assert.equal(f.host.dataset.mode, 'expanded')
  assert.deepEqual(f.workspace.state(), before)
  f.control('Close Aristotle').fire('click'); assert.equal(f.host.dataset.mode, 'hidden')
  assert.equal(f.control('Open Aristotle. Drag or use arrow keys to move.').hidden, true)
  f.workspace.toggle(); assert.equal(f.host.dataset.mode, 'compact')
  assert.equal(walk(f.host.shadowRoot).filter(n => n.tagName === 'IFRAME').length, 1)
  assert.equal(f.control('Open side panel fallback'), undefined)
  assert.equal(f.sent.some(message => message.type === 'ARISTOTLE_WORKSPACE_PANEL' || message.type === 'ARISTOTLE_WORKSPACE_OPEN'), false)
})

test('header offers only sidebar expansion; both modes stay anchored and bounded in one frame', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  const compact = f.workspace.state()
  const frame = walk(f.host.shadowRoot).find(n => n.tagName === 'IFRAME')
  assert.deepEqual(api.windowPosition(compact, viewport), { x: 836, y: 96 })
  assert.equal(f.control('Maximize Aristotle'), undefined)
  assert.equal(f.control('Restore Aristotle'), undefined)
  assert.ok(f.control('Minimize Aristotle'))
  assert.ok(f.control('Close Aristotle'))
  assert.equal(f.control('Open Aristotle. Drag or use arrow keys to move.').hidden, true)
  f.control('Expand Aristotle').fire('click')
  const expanded = f.workspace.state()
  assert.deepEqual(api.windowSize(expanded, viewport), { width: 520, height: 760 })
  assert.deepEqual(api.windowPosition(expanded, viewport), { x: 736, y: 96 })
  assert.ok(expanded.width < viewport.width / 2)
  assert.equal(expanded.x, compact.x, 'right-side anchor stays fixed')
  assert.equal(expanded.y, compact.y, 'top anchor stays fixed')
  f.control('Compact Aristotle').fire('click')
  assert.deepEqual(f.workspace.state(), compact)
  f.control('Expand Aristotle').fire('click')
  assert.deepEqual(f.workspace.state(), expanded)
  f.workspace.minimize()
  assert.equal(f.host.dataset.mode, 'minimized')
  f.flushSaves(); await flush()
  const saved = f.sent.filter(message => message.type === 'ARISTOTLE_WORKSPACE_SAVE').at(-1).layout
  assert.equal(saved.resumeMode, 'expanded')
  assert.equal(saved.restoreMode, 'expanded')
  assert.deepEqual(api.restoreLayout(saved, viewport), saved)
  f.workspace.toggle()
  assert.equal(f.host.dataset.mode, 'expanded', 'launcher resumes its previous window state')
  assert.deepEqual(f.workspace.state(), expanded)
  assert.equal(walk(f.host.shadowRoot).find(n => n.tagName === 'IFRAME'), frame)
  assert.equal(f.sent.some(message => message.type === 'ARISTOTLE_WORKSPACE_PANEL'), false)
})
test('header pointer capture moves only the window; drag and expanded resize persist bounded geometry', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  const drag = f.control('Move Aristotle. Use arrow keys.'), before = f.workspace.state()
  f.control('Expand Aristotle').fire('pointerdown', { clientX: 100, clientY: 100 })
  assert.equal(drag.captured.size, 0, 'controls cannot initiate header dragging')
  drag.fire('pointerdown', { clientX: 100, clientY: 100 })
  assert.equal(drag.hasPointerCapture(1), true)
  drag.fire('pointermove', { clientX: 50, clientY: 70 }); f.flushFrames(); drag.fire('pointerup')
  assert.equal(f.workspace.state().x, before.x - 50); assert.equal(f.workspace.state().y, before.y - 30)
  assert.equal(drag.captured.size, 0)
  f.flushSaves(); await flush()
  assert.equal(f.sent.at(-1).type, 'ARISTOTLE_WORKSPACE_SAVE')
  assert.equal(f.sent.at(-1).layout.x, before.x - 50)
  f.control('Expand Aristotle').fire('click')
  const resize = f.control('Resize Aristotle. Use arrow keys.'), expanded = f.workspace.state()
  resize.fire('pointerdown', { clientX: 100, clientY: 100 })
  resize.fire('pointermove', { clientX: 170, clientY: 130 }); f.flushFrames(); resize.fire('pointerup')
  assert.equal(f.workspace.state().width, Math.min(560, expanded.width + 70))
  assert.equal(f.workspace.state().height, 760)
  f.flushSaves(); await flush(); assert.equal(f.sent.at(-1).layout.width, Math.min(560, expanded.width + 70))
})
test('launcher dragging suppresses accidental opening; arrow keys move it and resize controls accessibly', async t => {
  const f = fixture(t); await flush()
  const launcher = f.control('Open Aristotle. Drag or use arrow keys to move.')
  launcher.fire('pointerdown', { clientX: 100, clientY: 100 })
  launcher.fire('pointermove', { clientX: 70, clientY: 100 }); f.flushFrames(); launcher.fire('pointerup')
  launcher.fire('click'); assert.equal(f.host.dataset.mode, 'minimized')
  const x = f.workspace.state().x
  const event = launcher.fire('keydown', { key: 'ArrowLeft' })
  assert.equal(event.defaultPrevented, true); assert.equal(f.workspace.state().x, x - 10)
  launcher.fire('click'); f.control('Expand Aristotle').fire('click')
  const resize = f.control('Resize Aristotle. Use arrow keys.'), width = f.workspace.state().width
  resize.fire('keydown', { key: 'ArrowRight' }); assert.equal(f.workspace.state().width, width + 10)
})

test('one left anchor survives launcher, compact, expanded, minimize, hide, restore and SPA changes', async t => {
  const f = fixture(t); await flush()
  const launcher = f.control('Open Aristotle. Drag or use arrow keys to move.')
  launcher.fire('pointerdown', { clientX: 100, clientY: 100 })
  launcher.fire('pointermove', { clientX: -1100, clientY: 100 })
  f.flushFrames(); launcher.fire('pointerup')
  const anchor = f.workspace.state().x
  assert.ok(anchor >= 8 && anchor <= 24)
  launcher.fire('click')
  assert.equal(f.host.dataset.mode, 'minimized', 'drag does not also open')
  launcher.fire('click')
  assert.equal(f.host.dataset.mode, 'compact')
  assert.equal(launcher.hidden, true)
  assert.equal(api.windowPosition(f.workspace.state(), viewport).x, 16)
  f.control('Expand Aristotle').fire('click')
  assert.equal(f.host.dataset.mode, 'expanded')
  assert.equal(f.workspace.state().x, anchor)
  assert.equal(api.windowPosition(f.workspace.state(), viewport).x, 16)
  f.control('Compact Aristotle').fire('click')
  assert.equal(f.host.dataset.mode, 'compact')
  f.workspace.sourceChanged()
  assert.equal(f.workspace.state().x, anchor)
  f.workspace.minimize()
  assert.equal(f.workspace.state().x, anchor)
  assert.equal(launcher.hidden, false)
  f.workspace.hide()
  assert.equal(launcher.hidden, true)
  assert.equal(walk(f.host.shadowRoot).find(n => n.className === 'window').hidden, true)
  f.workspace.toggle()
  assert.equal(f.workspace.state().displayMode, 'compact')
  assert.equal(f.workspace.state().x, anchor)
  f.flushSaves(); await flush()
  const saved = f.sent.filter(message => message.type === 'ARISTOTLE_WORKSPACE_SAVE').at(-1).layout
  assert.equal(api.restoreLayout(saved, viewport).x, anchor)
})

test('dragging clamps and snaps near edges without snapping a centered workspace', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  const drag = f.control('Move Aristotle. Use arrow keys.')
  drag.fire('pointerdown', { clientX: 100, clientY: 100 })
  drag.fire('pointermove', { clientX: -716, clientY: 100 }); f.flushFrames(); drag.fire('pointerup')
  assert.equal(api.windowPosition(f.workspace.state(), viewport).x, 16)
  drag.fire('pointerdown', { clientX: 100, clientY: 100 })
  drag.fire('pointermove', { clientX: 384, clientY: 100 }); f.flushFrames(); drag.fire('pointerup')
  assert.equal(api.windowPosition(f.workspace.state(), viewport).x, 300)
  drag.fire('pointerdown', { clientX: 100, clientY: 100 })
  drag.fire('pointermove', { clientX: -9000, clientY: -9000 }); f.flushFrames(); drag.fire('pointerup')
  const position = api.windowPosition(f.workspace.state(), viewport)
  assert.ok(position.x >= 16 && position.y >= 16)
  assert.ok(position.x + f.workspace.state().width <= viewport.width - 16)
  assert.ok(position.y + f.workspace.state().height <= viewport.height - 16)
})

test('narrow viewports center compact and expanded states and disable free dragging', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  Object.assign(f.window.visualViewport, { width: 390, height: 600 })
  f.window.visualViewport.fire('resize'); f.flushFrames()
  const narrow = { width: 390, height: 600 }
  assert.deepEqual(api.windowPosition(f.workspace.state(), narrow), { x: 8, y: 8 })
  const drag = f.control('Move Aristotle. Use arrow keys.')
  drag.fire('pointerdown', { clientX: 100, clientY: 100 })
  assert.equal(drag.captured.size, 0)
  f.control('Expand Aristotle').fire('click')
  assert.deepEqual(api.windowPosition(f.workspace.state(), narrow), { x: 8, y: 8 })
  assert.ok(f.workspace.state().width <= narrow.width - 16)
  assert.equal(f.control('Maximize Aristotle'), undefined)
})
test('viewport resize/zoom clamps restored window and launcher without a source remount', async t => {
  const prefs = { ...api.defaultLayout(viewport), x: 90_000, y: -90_000, width: 700, height: 900, displayMode: 'expanded' }
  const f = fixture(t, prefs); await flush()
  assert.equal(f.workspace.state().x, 1228); assert.equal(f.workspace.state().y, 8)
  const frame = walk(f.host.shadowRoot).find(n => n.tagName === 'IFRAME')
  Object.assign(f.window.visualViewport, { width: 350, height: 460, offsetLeft: 20, offsetTop: 30 })
  f.window.visualViewport.fire('resize'); f.flushFrames()
  const state = f.workspace.state()
  assert.ok(state.width <= 334 && state.height <= 444)
  assert.ok(state.x >= 28 && state.y >= 38)
  assert.ok(state.x + 44 <= 362)
  const position = api.windowPosition(state, { width: 350, height: 460, left: 20, top: 30 })
  assert.ok(position.x >= 28 && position.x + state.width <= 362)
  assert.equal(walk(f.host.shadowRoot).find(n => n.tagName === 'IFRAME'), frame)
})
test('malformed preferences recover to defaults; widths 320/360/420/500 and tiny viewports stay bounded', () => {
  for (const value of [undefined, {}, { ...api.defaultLayout(viewport), width: NaN },
    { ...api.defaultLayout(viewport), secret: 'unexpected' }, { ...api.defaultLayout(viewport), displayMode: 'unknown' }])
    assert.deepEqual(api.restoreLayout(value, viewport), api.defaultLayout(viewport))
  for (const width of [200, 320, 360, 420, 500, 1000]) {
    const bounds = { width, height: 600 }
    const result = api.clampLayout({ ...api.defaultLayout(viewport), width: 90_000, height: 90_000 }, bounds)
    const position = api.windowPosition(result, bounds)
    assert.ok(result.width <= width - 16 && position.x + result.width <= width - 8)
    assert.ok(result.height <= 584 && position.y + result.height <= 592)
    assert.ok(result.width >= Math.min(320, width - 16))
  }
})
test('UI preference storage is local, schema constrained and independent of accounts/projects/cloud', async t => {
  const previous = globalThis.chrome, writes = [], layout = api.defaultLayout(viewport)
  globalThis.chrome = { storage: { local: { async get(key) { return { [key]: layout } },
    async set(value) { writes.push(value) } }, get sync() { throw Error('Not cloud preferences') } } }
  t.after(() => globalThis.chrome = previous)
  assert.deepEqual(await api.readWorkspacePreference(), layout)
  await api.saveWorkspacePreference(layout)
  assert.deepEqual(writes, [{ [api.UI_PREFERENCE_KEY]: layout }])
  await assert.rejects(api.saveWorkspacePreference({ ...layout, apiKey: 'unexpected' }), /Invalid workspace preference/)
  assert.equal(writes.length, 1)
})

test('legacy persisted coordinates migrate to one anchor without losing left placement', () => {
  const legacy = { x: 8, y: 400, width: 360, height: 460,
    launcherX: 8, launcherY: 816, mode: 'compact', minimized: true, hidden: false }
  assert.equal(api.isLegacyWorkspaceLayout(legacy), true)
  const restored = api.restoreLayout(legacy, viewport)
  assert.deepEqual(restored, { x: 8, y: 816, width: 420, height: 640,
    displayMode: 'minimized', restoreMode: 'compact', resumeMode: 'compact' })
  assert.equal(api.windowPosition({ ...restored, displayMode: 'compact' }, viewport).x, 16)
})

test('previous preference format upgrades and invalid saved positions remain fully reachable', () => {
  const previous = { x: 90_000, y: -90_000, width: 360, height: 460, displayMode: 'expanded' }
  const restored = api.restoreLayout(previous, viewport)
  assert.equal(restored.displayMode, 'expanded')
  assert.equal(restored.restoreMode, 'expanded')
  assert.equal(restored.x, 1228)
  assert.equal(restored.y, 8)
  const position = api.windowPosition(restored, viewport)
  assert.ok(position.x >= 16 && position.y >= 16)
  assert.ok(position.x + restored.width <= viewport.width - 16)
  assert.ok(position.y + restored.height <= viewport.height - 16)
})
test('saved maximized preferences migrate to expanded and persist without moving the anchor', async t => {
  const old = { ...api.defaultLayout(viewport), x: 1212, y: 96, width: 420, height: 640,
    displayMode: 'maximized', restoreMode: 'compact', resumeMode: 'maximized' }
  const restored = api.restoreLayout(old, viewport)
  assert.equal(restored.displayMode, 'expanded')
  assert.equal(restored.resumeMode, 'expanded')
  assert.deepEqual(api.windowSize(restored, viewport), { width: 520, height: 760 })
  assert.deepEqual(api.windowPosition(restored, viewport), { x: 736, y: 96 })
  assert.equal(restored.x, old.x); assert.equal(restored.y, old.y)
  const f = fixture(t, old); await flush(); f.flushSaves(); await flush()
  assert.equal(f.host.dataset.mode, 'expanded')
  assert.deepEqual(f.sent.filter(m => m.type === 'ARISTOTLE_WORKSPACE_SAVE').at(-1).layout, restored)
  assert.equal(f.control('Maximize Aristotle'), undefined)
  const minimized = api.restoreLayout({ ...old, displayMode: 'minimized' }, viewport)
  assert.equal(minimized.displayMode, 'minimized')
  assert.equal(minimized.resumeMode, 'expanded')
  assert.deepEqual(api.windowSize(minimized, viewport), { width: 520, height: 760 })
})

test('desktop window sizes remain sidebar width, and default position keeps a right margin', () => {
  const compact = { ...api.defaultLayout(viewport), displayMode: 'compact' }
  assert.deepEqual(api.windowSize(compact, viewport), { width: 420, height: 640 })
  assert.deepEqual(api.windowPosition(compact, viewport), { x: 836, y: 96 })
  const expanded = api.switchLayoutMode(compact, viewport)
  assert.deepEqual(api.windowSize(expanded, viewport), { width: 520, height: 760 })
  assert.deepEqual(api.windowPosition(expanded, viewport), { x: 736, y: 96 })
  assert.equal(expanded.x, compact.x)
  const largest = api.clampLayout({ ...expanded, width: 10_000, height: 10_000 }, viewport)
  assert.equal(largest.width, 560)
  assert.equal(largest.height, 760)
  assert.ok(largest.width < viewport.width / 2)
})
test('own root, Shadow descendants and insertion/removal mutations never become page content changes', async t => {
  const f = fixture(t); await flush()
  const node = f.control('Move Aristotle. Use arrow keys.')
  assert.equal(api.isAristotleNode(node), true)
  assert.equal(api.isAristotleNode(f.document.body), false)
  for (const record of [
    { type: 'attributes', target: f.host },
    { type: 'characterData', target: node },
    { type: 'childList', target: f.document.documentElement, addedNodes: [f.host], removedNodes: [] },
    { type: 'childList', target: f.document.documentElement, addedNodes: [], removedNodes: [f.host] }])
    assert.equal(api.isAristotleMutation(record), true)
  assert.equal(api.isAristotleMutation({ type: 'childList', target: f.document.body,
    addedNodes: [f.host, f.document.body], removedNodes: [] }), false)
  const css = f.host.shadowRoot.adoptedStyleSheets[0].text
  assert.match(css, /pointer-events: none/); assert.match(css, /pointer-events: auto/)
  assert.match(css, /1000000/); assert.doesNotMatch(css, /2147483647|@keyframes/)
})
test('context invalidation destroys host, frame, timers, animation callbacks, pointer capture and listeners once', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  const guard = api.createExtensionContextGuard({ id: extensionId,
    async sendMessage() { throw Error('Extension context invalidated.') } }, () => f.workspace.destroy())
  f.control('Move Aristotle. Use arrow keys.').fire('pointerdown')
  f.window.visualViewport.fire('resize')
  const listeners = walk(f.host.shadowRoot)
  await guard.sendMessage({ type: 'test' }); await guard.sendMessage({ type: 'test' })
  assert.equal(f.document.getElementById(api.FLOATING_ROOT_ID), undefined)
  assert.equal(f.timers.size, 0); assert.equal(f.frames.size, 0)
  assert.ok(listeners.every(n => [...n.listeners.values()].every(set => set.size === 0)))
  assert.ok([...f.window.listeners.values()].every(set => set.size === 0))
  assert.ok([...f.window.visualViewport.listeners.values()].every(set => set.size === 0))
  assert.ok(listeners.every(n => n.captured.size === 0))
})
test('toolbar and unsupported URL classification preserve direct fallback and deny privileged contexts', () => {
  for (const url of ['chrome://extensions','chrome-extension://abc/index.html','about:blank','file:///tmp/test',
    'https://chromewebstore.google.com/detail/example', 'https://chrome.google.com/webstore/detail/test', 'https://user:password@example.com'])
    assert.equal(api.isSupportedWorkspaceUrl(url), false)
  for (const url of ['https://youtube.com/watch?v=KU9wIGeXD9U','https://en.wikipedia.org/wiki/React',
    'https://x.com/user/status/123','https://amazon.in/dp/B012345678','https://flipkart.com/p/item','https://github.com','https://example.com'])
    assert.equal(api.isSupportedWorkspaceUrl(url), true)
})
test('frame resources, menus and portals remain isolated; mode switches use the shared App and no generation API', async () => {
  const source = await readFile('src/workspace/main.tsx', 'utf8')
  assert.match(source, /attachShadow\(\{ mode: 'open' \}\)/)
  assert.match(source, /shadow.append\(container, portals\)/)
  assert.match(source, /createRoot\(container\)/)
  assert.match(source, /<App hostTabId=/)
  assert.doesNotMatch(source, /\[data-workspace-mode=compact\].*\.panel-/)
  assert.doesNotMatch(source, /createPortal\([^)]*document.body|postMessage|analyze\(|fetch\(/)
  assert.ok(source.indexOf("ARISTOTLE_WORKSPACE_FRAME") < source.indexOf('createRoot(container)'), 'auth precedes private app mount')
  const app = await readFile('src/App.tsx', 'utf8')
  assert.match(app, /ActiveProjectContext.Provider value=\{activeProject\}/)
  assert.doesNotMatch(app, /if \(workspaceMode === 'compact'\) setView\('current'\)/)
  assert.match(app, /panel-content min-h-0 flex-1 overflow-y-auto overflow-x-hidden/)
  assert.match(app, /panel-footer shrink-0/)
  assert.match(app, /sidebar-layout mx-auto flex h-full min-h-0 w-full max-w-lg flex-col/)
  assert.match(app, /<Header onCommand=/)
  assert.match(app, /<nav aria-label="Aristotle views"/)
  assert.doesNotMatch(app, /<nav hidden=|<Header compact=|<ProjectContextBar[^>]*compact=/)
  assert.ok(app.indexOf('<nav aria-label="Aristotle views"') < app.indexOf('<main className="panel-content'))
  assert.ok(app.indexOf('<main className="panel-content') < app.indexOf('<footer className="panel-footer'))
})

function workerFixture(t) {
  const previous = globalThis.chrome, session = {}, local = {}, notices = [], hostMessages = []
  let handler, removed
  globalThis.chrome = { runtime: { id: extensionId,
    onMessage: { addListener(fn) { handler = fn } },
    async sendMessage(value) { notices.push(value) } },
    tabs: { onRemoved: { addListener(fn) { removed = fn } },
      async sendMessage(id, message, options) { hostMessages.push({ id, message, options }); return { mode: 'compact', ok: true } } },
    storage: Object.fromEntries([['session', session], ['local', local]].map(([key, data]) => [key, {
      async get(key) { return { [key]: data[key] } }, async set(value) { Object.assign(data, structuredClone(value)) },
      async remove(key) { delete data[key] } }])) }
  api.installFloatingMessages()
  t.after(() => globalThis.chrome = previous)
  const hostSender = { id: extensionId, url: 'https://example.com/article', frameId: 0,
    documentId: 'source-A', tab: { id: 7, windowId: 5 } }
  const send = (message, sender = hostSender) => new Promise(resolve => {
    const result = handler(message, sender, resolve)
    if (result !== true) resolve(undefined)
  })
  return { send, hostSender, session, local, notices, hostMessages, removed: id => removed(id) }
}
test('palette request reaches only the authorized private frame in the existing root', async t => {
  const f = workerFixture(t)
  const hello = await f.send({type:'ARISTOTLE_WORKSPACE_HELLO'})
  const frameSender = {...f.hostSender,url:`chrome-extension://${extensionId}/floating.html?ticket=${hello.ticket}`,
    frameId:3,documentId:'palette-frame'}
  assert.equal((await f.send({type:'ARISTOTLE_WORKSPACE_FRAME'},frameSender)).ok,true)
  const request = {type:'ARISTOTLE_WORKSPACE_PALETTE_REQUEST',ticket:hello.ticket}
  assert.deepEqual(await f.send(request),{ok:true})
  assert.deepEqual(f.hostMessages.at(-1),{id:7,message:{type:'ARISTOTLE_WORKSPACE_PALETTE_OPEN',ticket:hello.ticket},
    options:{documentId:'palette-frame'}})
  assert.deepEqual(await f.send(request,{...f.hostSender,documentId:'forged-page'}),{ok:false})
  assert.deepEqual(await f.send(request,frameSender),{ok:false})
  assert.deepEqual(await f.send({...request,ticket}),{ok:false})
})
test('worker authorizes host and one packaged frame per document; ticket reuse/forged messages are rejected', async t => {
  const f = workerFixture(t)
  const first = await f.send({ type: 'ARISTOTLE_WORKSPACE_HELLO' })
  assert.equal(first.ok, true); assert.ok(api.validTicket(first.ticket))
  const same = await f.send({ type: 'ARISTOTLE_WORKSPACE_HELLO' })
  assert.equal(same.ticket, first.ticket)
  const frameSender = { ...f.hostSender, url: `chrome-extension://${extensionId}/floating.html?ticket=${first.ticket}`,
    frameId: 3, documentId: 'frame-A' }
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_FRAME' }, frameSender), { ok: true, tabId: 7, mode: 'compact' })
  assert.equal(f.hostMessages[0].options.frameId, 0)
  for (const sender of [
    { ...frameSender, frameId: 4, documentId: 'clone' },
    { ...frameSender, id: 'other-extension' },
    { ...frameSender, origin: 'null' },
    { ...frameSender, origin: 'https://example.com' },
    { ...frameSender, url: `https://hostile.example/?ticket=${first.ticket}` },
    { ...frameSender, url: `chrome-extension://${extensionId}/floating.html?ticket=${ticket}` }])
    assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_FRAME' }, sender), { ok: false })
  // AI settings can reload the same authorized frame without authorizing a clone.
  assert.equal((await f.send({ type: 'ARISTOTLE_WORKSPACE_FRAME' }, { ...frameSender, documentId: 'frame-reloaded' })).ok, true)
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_READY' }, frameSender), { ok: false })
  assert.equal((await f.send({ type: 'ARISTOTLE_WORKSPACE_READY' }, { ...frameSender, documentId: 'frame-reloaded' })).ok, true)
  const next = await f.send({ type: 'ARISTOTLE_WORKSPACE_HELLO' }, { ...f.hostSender, documentId: 'source-B' })
  assert.notEqual(next.ticket, first.ticket)
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_FRAME' }, frameSender), { ok: false })
})
test('worker exposes only public local layout/appearance, validates payloads, and never sends account/project data to the host', async t => {
  const f = workerFixture(t), layout = api.defaultLayout(viewport)
  const hello = await f.send({ type: 'ARISTOTLE_WORKSPACE_HELLO' })
  assert.deepEqual(Object.keys(hello).sort(), ['appearance','layout','ok','ticket'])
  assert.deepEqual(hello.appearance, { theme: 'graphite', glassIntensity: 'balanced' })
  for (const request of [
    { type: 'ARISTOTLE_WORKSPACE_HELLO', apiKey: 'unexpected' },
    { type: 'ARISTOTLE_WORKSPACE_SAVE', ticket: hello.ticket, layout: { ...layout, memory: [] } },
    { type: 'ARISTOTLE_WORKSPACE_SAVE', ticket, layout },
    { type: 'ARISTOTLE_WORKSPACE_UNSUPPORTED', project: 'private' }])
    assert.deepEqual(await f.send(request), { ok: false })
  assert.deepEqual(f.local, {})
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_SAVE', ticket: hello.ticket, layout }), { ok: true })
  assert.deepEqual(f.local, { [api.UI_PREFERENCE_KEY]: layout })
  assert.deepEqual(f.notices, [{ type: 'ARISTOTLE_WORKSPACE_MODE', ticket: hello.ticket, mode: 'compact' }])
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_SAVE', ticket: hello.ticket,
    layout: { ...layout, displayMode: 'maximized', restoreMode: 'expanded', resumeMode: 'maximized' } }), { ok: false })
  assert.equal(f.notices.at(-1).mode, 'compact', 'legacy maximized mode cannot be saved again')
  assert.deepEqual(await f.send({ type: 'ARISTOTLE_WORKSPACE_SAVE', ticket: hello.ticket, layout },
    { ...f.hostSender, documentId: 'stale-document' }), { ok: false })
  f.removed(7); await flush(); assert.deepEqual(f.session, {})
})
test('host rejects unexpected frame tickets; Escape stays inside Aristotle and stale callbacks stay quiet', async t => {
  const f = fixture(t); await flush(); f.workspace.toggle()
  assert.equal(f.workspace.frameReady('forged'), false)
  assert.equal(f.workspace.frameReady(ticket), true)
  assert.equal(f.timers.size, 1, 'only pending preference save remains, load timeout cleared')
  f.host.shadowRoot.fire('keydown', { key: 'Escape', defaultPrevented: true })
  assert.equal(f.host.dataset.mode, 'compact', 'a menu consumed Escape first')
  f.host.shadowRoot.fire('keydown', { key: 'Escape' })
  assert.equal(f.host.dataset.mode, 'minimized')
  assert.equal(f.document.listeners.has('keydown'), false, 'no page keyboard listener')
  f.workspace.destroy(); f.invalidate(); f.workspace.toggle(); f.window.fire('resize')
  f.flushSaves(); assert.equal(f.timers.size, 0)
})

test('real content script integrates one host with extraction watchers, ignores its UI, preserves SPA layout, and tears everything down', async () => {
  const script = await build({ entryPoints: ['src/content/contentScript.ts'], bundle: true,
    write: false, platform: 'browser', format: 'iife', define: { 'import.meta.env': '{"DEV":false}' }, plugins: [inlineCss] })
  const f = domFixture(), intervals = new Map(), runtimeListeners = new Set(), sent = []
  let observer
  const runtime = { id: extensionId, getURL: path => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener: fn => runtimeListeners.add(fn), removeListener: fn => runtimeListeners.delete(fn) },
    async sendMessage(message) { sent.push(message); return message.type === 'ARISTOTLE_WORKSPACE_HELLO' ? { ok: true, ticket } : { ok: true } } }
  const context = createContext({ ...f.globals, chrome: { runtime }, URL, location: { href: 'https://example.com/source-a' },
    console, setInterval(fn) { intervals.set(1, fn); return 1 }, clearInterval: id => intervals.delete(id),
    MutationObserver: class { constructor(fn) { this.callback = fn; observer = this } observe() {} disconnect() { this.disconnected = true } } })
  runInContext(script.outputFiles[0].text, context); await flush()
  const host = f.document.getElementById(api.FLOATING_ROOT_ID)
  assert.ok(host); assert.equal(host.shadowRoot.mode, 'open')
  runInContext(script.outputFiles[0].text, context); await flush()
  assert.equal(runtimeListeners.size, 1)
  assert.equal(walk(f.document.documentElement).filter(n => n.id === api.FLOATING_ROOT_ID).length, 1)
  const listener = [...runtimeListeners][0]
  listener({ type: 'ARISTOTLE_WORKSPACE_TOGGLE' }, { id: extensionId, url: `chrome-extension://${extensionId}/background.js` }, () => {})
  f.flushSaves(); await flush()
  walk(host.shadowRoot).find(n => n.attributes['aria-label'] === 'Expand Aristotle').fire('click')
  f.flushSaves(); await flush()
  assert.equal(host.dataset.mode, 'expanded')
  const frame = walk(host.shadowRoot).find(n => n.tagName === 'IFRAME'), position = walk(host.shadowRoot).find(n => n.className === 'window').style.transform
  const countNotices = () => sent.filter(m => m.type === 'ATREUS_CONTENT_CHANGED').length
  observer.callback([{ target: host, type: 'attributes' }])
  observer.callback([{ target: f.document.documentElement, type: 'childList', addedNodes: [host], removedNodes: [] }])
  f.document.fire('change', { target: host })
  assert.equal(countNotices(), 0)
  assert.ok([...f.timers.values()].every(item => item.delay === 12000), 'UI causes no source debounce timer')
  context.location.href = 'https://example.com/source-b'; f.document.body.textContent = 'New source'
  observer.callback([{ target: f.document.body, type: 'characterData' }])
  for (const [id, item] of [...f.timers]) if (item.delay <= 900) { f.timers.delete(id); item.fn() }
  await flush()
  assert.equal(countNotices(), 1)
  assert.equal(walk(host.shadowRoot).find(n => n.tagName === 'IFRAME'), frame)
  assert.equal(walk(host.shadowRoot).find(n => n.className === 'window').style.transform, position)
  assert.equal(host.dataset.mode, 'expanded', 'SPA navigation retains display state')
  assert.equal(intervals.size,0, 'source and context detection do not poll')
  runtime.id = undefined; f.window.fire('focus')
  assert.equal(observer.disconnected, true); assert.equal(runtimeListeners.size, 0)
  assert.equal(f.timers.size, 0); assert.equal(f.frames.size, 0); assert.equal(intervals.size, 0)
  assert.equal(f.document.getElementById(api.FLOATING_ROOT_ID), undefined)
  observer.callback([{target:f.document.body,type:'characterData'}]); await flush()
  assert.equal(countNotices(), 1, 'old script stays quiet after invalidation')
})

test('extension reload removes a stale floating root and installs exactly one new host', async () => {
  const script = await build({ entryPoints: ['src/content/contentScript.ts'], bundle: true,
    write: false, platform: 'browser', format: 'iife', define: { 'import.meta.env': '{"DEV":false}' }, plugins: [inlineCss] })
  const f = domFixture(), runtimeListeners = new Set()
  const runtime = id => ({ id, getURL: path => `chrome-extension://${id}/${path}`,
    onMessage: { addListener: fn => runtimeListeners.add(fn), removeListener: fn => runtimeListeners.delete(fn) },
    async sendMessage(message) { return message.type === 'ARISTOTLE_WORKSPACE_HELLO' ? { ok: true, ticket } : { ok: true } } })
  const firstRuntime = runtime(extensionId)
  const context = createContext({ ...f.globals, chrome: { runtime: firstRuntime }, URL,
    location: { href: 'https://example.com/source' }, console,
    MutationObserver: class { observe() {} disconnect() {} } })
  runInContext(script.outputFiles[0].text, context); await flush()
  const oldRoot = f.document.getElementById(api.FLOATING_ROOT_ID)
  assert.ok(oldRoot)
  firstRuntime.id = undefined
  context.chrome.runtime = runtime(extensionId)
  runInContext(script.outputFiles[0].text, context); await flush()
  const roots = walk(f.document.documentElement).filter(node => node.id === api.FLOATING_ROOT_ID)
  assert.equal(roots.length, 1)
  assert.notEqual(roots[0], oldRoot)
  assert.equal(runtimeListeners.size, 1)
  assert.equal(walk(roots[0].shadowRoot).filter(node => node.className === 'launcher').length, 1)
})
test('focused synchronous API guard catches invalidation, cleans up once and surfaces unrelated errors', () => {
  let cleanups = 0
  const guard = api.createExtensionContextGuard({ id: extensionId, async sendMessage() {} }, () => cleanups++)
  assert.equal(guard.run(() => 'normal-url'), 'normal-url')
  assert.throws(() => guard.run(() => { throw Error('Genuine failure') }), /Genuine failure/)
  assert.equal(guard.run(() => { throw Error('Extension context invalidated.') }), undefined)
  assert.equal(guard.run(() => { throw Error('Must not execute again') }), undefined)
  assert.equal(cleanups, 1)
})
