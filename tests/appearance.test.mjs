import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { createContext, runInContext } from 'node:vm'
import { domFixture, Node, walk } from './fixtures/workspaceDom.mjs'

const cssPlugin = { name: 'css', setup(b) {
  b.onResolve({ filter: /\.css\?inline$/ }, a => ({ path: resolve(a.resolveDir, a.path.split('?')[0]), namespace: 'css' }))
  b.onLoad({ filter: /.*/, namespace: 'css' }, async a => ({ contents: await readFile(a.path, 'utf8'), loader: 'text' }))
} }
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
export * from './src/appearance/themes'; export * from './src/appearance/styles';
export * from './src/appearance/preferenceStore'; export * from './src/workspace/mountFloatingWorkspace';
export * from './extension/appearance';
` }, bundle: true, write: false, format: 'esm', platform: 'node', plugins: [cssPlugin] })
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const flush = () => new Promise(resolve => setImmediate(resolve))
const preference = (theme = 'graphite', glassIntensity = 'balanced') => ({ theme, glassIntensity })
const ticket = '12345678-1234-4123-8123-123456789abc', extensionId = 'a'.repeat(32)
function storageFixture(saved) {
  const data = { [api.APPEARANCE_KEY]: saved }, writes = [], readers = [], listeners = new Set()
  const changes = { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) }
  const notify = (items, area = 'local') => { for (const listener of listeners) listener(items, area) }
  const storage = { async get(key) { readers.push(key); return { [key]: structuredClone(data[key]) } },
    async set(value) {
      writes.push(structuredClone(value))
      const oldValue = data[api.APPEARANCE_KEY]; Object.assign(data, structuredClone(value))
      notify({ [api.APPEARANCE_KEY]: { oldValue, newValue: data[api.APPEARANCE_KEY] } })
    } }
  return { data, storage, changes, notify, writes, readers, listeners }
}
function appearanceFixture(t) {
  const f = domFixture(), media = new Map()
  f.document.nodeType = 9; f.document.adoptedStyleSheets = []
  f.window.matchMedia = query => {
    if (!media.has(query)) {
      const event = new Node('media'); event.matches = false
      event.change = matches => { event.matches = matches; event.fire('change') }
      media.set(query, event)
    }
    return media.get(query)
  }
  const globals = { ...f.globals, CSS: { supports: () => true } }
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]))
  Object.assign(globalThis, globals); t.after(() => Object.assign(globalThis, previous))
  const host = new Node('div'), shadow = host.attachShadow({ mode: 'open' })
  shadow.adoptedStyleSheets = []
  return { ...f, host, shadow, media }
}

test('invalid, obsolete, extra-field and CSS-like saved preferences fall back to Graphite/Balanced', () => {
  for (const value of [undefined, null, '', [], {}, { theme: 'purple', glassIntensity: 'high' },
    { theme: 'frost', glassIntensity: 'extreme' }, { ...preference('violet'), css: 'url(https://example.com)' },
    { theme: 'red; } * { display:none', glassIntensity: 'low' }])
    assert.deepEqual(api.restoreAppearance(value), preference())
  assert.equal(api.THEME_IDS.length, 10)
  for (const id of api.THEME_IDS) assert.deepEqual(api.validateAppearance(preference(id)), preference(id))
})

test('appearance and glass intensity persist once in browser-local UI storage across new sessions', async () => {
  const f = storageFixture(undefined), first = api.createAppearanceStore(f.storage, f.changes)
  await first.initialize(); await first.save(preference('violet', 'high')); first.dispose()
  const second = api.createAppearanceStore(f.storage, f.changes)
  await second.initialize(); await second.initialize()
  assert.deepEqual(second.getSnapshot(), preference('violet', 'high'))
  assert.deepEqual(f.readers, [api.APPEARANCE_KEY, api.APPEARANCE_KEY])
  assert.deepEqual(Object.keys(f.writes[0]), ['aristotle_ui_appearance_v1'])
  assert.equal(f.listeners.size, 1); second.dispose(); assert.equal(f.listeners.size, 0)
})

test('preview updates synchronously before storage resolves; failures are surfaced and do not roll back the chosen theme', async () => {
  let rejectWrite
  const store = api.createAppearanceStore({ async get() { return {} }, set() { return new Promise((_, reject) => rejectWrite = reject) } })
  await store.initialize()
  let notices = 0; const unsubscribe = store.subscribe(() => notices++)
  const saved = store.save(preference('frost'))
  assert.deepEqual(store.getSnapshot(), preference('frost')); assert.equal(notices, 1)
  await flush(); rejectWrite(Error('Storage unavailable'))
  await assert.rejects(saved, /Storage unavailable/)
  assert.deepEqual(store.getSnapshot(), preference('frost'))
  unsubscribe(); await assert.rejects(store.save({ ...preference(), unsafe: true }), /Invalid appearance/)
  store.dispose()
})

test('late startup reads and older queued writes cannot reverse a newer immediate preview', async () => {
  const f = storageFixture(preference('amber'))
  let completeRead
  f.storage.get = () => new Promise(resolve => completeRead = resolve)
  const store = api.createAppearanceStore(f.storage, f.changes), initialized = store.initialize()
  const one = store.save(preference('midnight')), two = store.save(preference('oled', 'low'))
  completeRead({ [api.APPEARANCE_KEY]: preference('amber') })
  await initialized; assert.deepEqual(store.getSnapshot(), preference('oled', 'low'))
  await Promise.all([one, two]); assert.deepEqual(store.getSnapshot(), preference('oled', 'low'))
  assert.deepEqual(f.data[api.APPEARANCE_KEY], preference('oled', 'low'))
  store.dispose()
})

test('explicit Graphite selection supersedes a slow restore even when it matches the initial default', async () => {
  let completeRead
  const store=api.createAppearanceStore({get:()=>new Promise(resolve=>completeRead=resolve),async set(){}})
  const initializing=store.initialize(),saving=store.save(preference())
  completeRead({[api.APPEARANCE_KEY]:preference('violet')})
  await Promise.all([initializing,saving]);assert.deepEqual(store.getSnapshot(),preference());store.dispose()
})

test('storage updates synchronize private/native settings; account/knowledge/provider changes are ignored', async () => {
  const f = storageFixture(preference()), first = api.createAppearanceStore(f.storage, f.changes), second = api.createAppearanceStore(f.storage, f.changes)
  await Promise.all([first.initialize(), second.initialize()])
  await first.save(preference('emerald')); assert.deepEqual(second.getSnapshot(), preference('emerald'))
  let notices = 0; second.subscribe(() => notices++)
  f.notify({ projects: { newValue: [] }, atreus_ai_preferences_v1: { newValue: {} } })
  f.notify({ [api.APPEARANCE_KEY]: { newValue: preference('rose') } }, 'sync')
  assert.equal(notices, 0); assert.deepEqual(second.getSnapshot(), preference('emerald'))
  f.notify({ [api.APPEARANCE_KEY]: { newValue: null } }); assert.deepEqual(second.getSnapshot(), preference())
  first.dispose(); second.dispose()
})

for (const [id, background, accent, scheme] of [
  ['graphite', '#111215', '#d1d6e0', 'dark'], ['violet', '#0d0b12', '#b69bff', 'dark'],
  ['midnight', '#0c111a', '#96bbf4', 'dark'], ['frost', '#fcfdff', '#39568f', 'light'], ['oled', '#000000', '#d5d9e2', 'dark'],
]) test(`${id} applies semantic tokens inside its Shadow root without replacing nodes`, t => {
  const f = appearanceFixture(t), styles = api.mountAppearanceStyles(f.shadow)
  const child = new Node('button'); f.shadow.append(child)
  const sheet = f.shadow.adoptedStyleSheets[0]
  styles.update(preference(id))
  assert.equal(f.shadow.adoptedStyleSheets[0], sheet); assert.equal(f.shadow.children[0], child)
  assert.match(sheet.text, /:host \{/)
  assert.ok(sheet.text.includes(`--at-bg: ${background} !important`))
  assert.ok(sheet.text.includes(`--at-accent: ${accent} !important`))
  assert.ok(sheet.text.includes(`color-scheme: ${scheme} !important`))
  assert.equal(f.host.dataset.theme, id)
  if (id === 'oled') { assert.match(sheet.text, /--glass-blur: 0px/); assert.match(sheet.text, /--glass-reflection-display: none/) }
  styles.dispose()
})

test('System follows light/dark media changes while explicit selections remain unchanged', t => {
  const f = appearanceFixture(t), styles = api.mountAppearanceStyles(f.shadow, preference('system'))
  const light = f.media.get('(prefers-color-scheme: light)'), sheet = f.shadow.adoptedStyleSheets[0]
  light.change(true); assert.match(sheet.text, /--at-bg: #fcfdff/)
  light.change(false); assert.match(sheet.text, /--at-bg: #111215/)
  styles.update(preference('violet')); const before = sheet.text
  light.change(true); assert.equal(sheet.text, before)
  assert.equal(f.host.dataset.theme, 'violet'); styles.dispose()
})

test('reduced transparency overrides High glass with opaque surfaces/no reflection and retains theme identity', t => {
  const f = appearanceFixture(t), styles = api.mountAppearanceStyles(f.shadow, preference('violet', 'high'))
  const reduced = f.media.get('(prefers-reduced-transparency: reduce)'), sheet = f.shadow.adoptedStyleSheets[0]
  assert.match(sheet.text, /--glass-blur: 26px/)
  reduced.change(true)
  assert.match(sheet.text, /--glass-blur: 0px/); assert.match(sheet.text, /--glass-blur-soft: 0px/)
  assert.match(sheet.text, /--glass-highlight: transparent/); assert.match(sheet.text, /--glass-reflection-display: none/)
  assert.match(sheet.text, /--glass-bg: rgba\(33, 28, 44, 1\)/)
  assert.match(sheet.text, /--glass-control-bg: var\(--glass-fallback\)/)
  assert.match(sheet.text, /--at-accent: #b69bff/)
  reduced.change(false); assert.match(sheet.text, /--glass-blur: 26px/)
  styles.dispose(); assert.equal(f.shadow.adoptedStyleSheets.length, 0)
  for (const media of f.media.values()) assert.equal(media.listeners.get('change').size, 0)
})

test('native fallback and private Shadow roots use the same tokens and independently owned sheets', t => {
  const f = appearanceFixture(t), native = api.mountAppearanceStyles(f.document), privateRoot = api.mountAppearanceStyles(f.shadow)
  native.update(preference('frost')); privateRoot.update(preference('frost'))
  const one = f.document.adoptedStyleSheets[0].text, two = f.shadow.adoptedStyleSheets[0].text
  assert.equal(one.replace(':root', ':host'), two); assert.notEqual(f.document.adoptedStyleSheets[0], f.shadow.adoptedStyleSheets[0])
  native.dispose(); privateRoot.dispose()
})

const rgb = color => color.startsWith('#') ? color.slice(1).match(/../g).map(v => parseInt(v, 16)) : color.match(/[\d.]+/g).map(Number)
const luminance = values => values.slice(0,3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v+.055)/1.055)**2.4)
  .reduce((sum,v,i) => sum + v*[.2126,.7152,.0722][i],0)
const contrast = (a,b) => { const v = [luminance(a),luminance(b)].sort((a,b)=>b-a); return (v[0]+.05)/(v[1]+.05) }
const over = (color, base) => color.slice(0,3).map((v,i) => v*(color[3] ?? 1)+base[i]*(1-(color[3] ?? 1)))
test('every palette/intensity maintains 4.5:1 text/button contrast and 3:1 focus contrast', () => {
  for (const theme of api.THEME_IDS) for (const glassIntensity of api.GLASS_INTENSITIES) for (const light of [false,true]) {
    const t = api.appearanceTokens(preference(theme,glassIntensity), {light,backdropSupported:true})
    const base = rgb(t['--at-bg']), fallback = rgb(t['--glass-fallback'])
    const backgrounds = [base, fallback, rgb(t['--at-surface']), rgb(t['--at-surface-raised']),
      rgb(t['--glass-bg-hover']), over(rgb(t['--glass-bg']), [255,255,255]), over(rgb(t['--glass-bg']), [0,0,0]),
      over(rgb(t['--glass-bg-strong']), [255,255,255]), over(rgb(t['--glass-bg-subtle']), base),
      over(rgb(t['--accent-hover']), fallback)]
    for (const role of ['--at-text','--at-muted','--at-muted-subtle']) for (const bg of backgrounds)
      assert.ok(contrast(rgb(t[role]),bg)>=4.5, `${theme}/${glassIntensity}/${role} contrast ${contrast(rgb(t[role]),bg)}`)
    assert.ok(contrast(rgb(t['--at-accent']),rgb(t['--accent-ink']))>=4.5, `${theme} button`)
    assert.ok(contrast(rgb(t['--at-border-focus']),fallback)>=3, `${theme} focus`)
    for (const role of ['--at-success','--at-warning','--at-danger'])
      assert.ok(contrast(rgb(t[role]),rgb(t['--at-surface']))>=4.5, `${theme} ${role}`)
  }
})

test('Aurora dual tone stays confined to selected, shell highlight, focused composer and logo roles', async () => {
  const tokens = api.appearanceTokens(preference('aurora'))
  const gradients = Object.entries(tokens).filter(([,value]) => value.includes('gradient')).map(([key])=>key)
  assert.deepEqual(gradients, ['--accent-selected','--accent-shell-highlight'])
  for (const id of api.THEME_IDS.filter(id=>id!=='aurora')) assert.equal(api.appearanceTokens(preference(id))['--accent-selected'],'none')
  const css = await readFile('src/styles.css','utf8')
  assert.match(css, /\.composer-shell:focus-within[^}]*background-image: var\(--accent-selected\)/)
  assert.doesNotMatch(css, /transition:[^;]*(?:box-shadow|backdrop|\ball\b)/)
  assert.match(css, /\.material-reflection::before \{ display: none; \}/)
})

test('selection toolbar inherits the workspace theme; switching preserves iframe/layout/source state and defeats late bootstrap', async t => {
  const f = appearanceFixture(t), sent = []
  let complete
  const pending = new Promise(resolve => complete = resolve)
  const previous = globalThis.chrome
  globalThis.chrome = { runtime: {id:extensionId,getURL:path=>`chrome-extension://${extensionId}/${path}`} }
  t.after(()=>globalThis.chrome=previous)
  const guard = { isValid:()=>true,run:fn=>fn(),async request(message) {sent.push(message);return message.type==='ARISTOTLE_WORKSPACE_HELLO'?await pending:{ok:true}} }
  const workspace = api.mountFloatingWorkspace(guard), host=f.document.getElementById('aristotle-floating-root')
  workspace.updateAppearance(preference('violet'))
  complete({ok:true,ticket,appearance:preference('amber')}); await flush()
  assert.equal(host.dataset.theme,'violet','stale bootstrap cannot reverse a new theme')
  workspace.toggle(); const frame=walk(host.shadowRoot).find(n=>n.tagName==='IFRAME'), layout=workspace.state(), before=sent.length
  const toolbar=walk(host.shadowRoot).find(n=>n.className==='selection-toolbar')
  assert.ok(toolbar); assert.equal(toolbar.parentElement,host.shadowRoot)
  workspace.updateAppearance(preference('frost','high')); await flush()
  assert.equal(walk(host.shadowRoot).find(n=>n.tagName==='IFRAME'),frame)
  assert.deepEqual(workspace.state(),layout); assert.equal(sent.length,before,'theme sends no runtime/source/AI messages')
  assert.equal(host.dataset.theme,'frost'); assert.equal(host.dataset.glassIntensity,'high')
  const css=host.shadowRoot.adoptedStyleSheets[0].text
  assert.match(css,/\.selection-toolbar[^}]*var\(--glass-border\)/)
  assert.match(host.shadowRoot.adoptedStyleSheets[1].text,/--glass-fallback: #f2f5fa !important/)
  workspace.destroy(); assert.equal(f.document.getElementById('aristotle-floating-root'),undefined)
})

test('worker broadcasts only validated public appearance to supported top-level tabs, ignoring knowledge changes', async t => {
  const f=storageFixture(preference('midnight','low')), sent=[], previous=globalThis.chrome
  globalThis.chrome={storage:{local:f.storage,onChanged:f.changes},tabs:{async query(){return [{id:1,url:'https://youtube.com/watch?v=KU9wIGeXD9U'},{id:2,url:'chrome://extensions'},{id:3,url:'https://example.com'}]},async sendMessage(id,message,options){sent.push({id,message,options})}}}
  t.after(()=>globalThis.chrome=previous); api.installAppearanceMessages()
  f.notify({projects:{newValue:[]}}); await flush(); assert.equal(sent.length,0)
  f.notify({[api.APPEARANCE_KEY]:{newValue:preference('midnight','low')}}); await flush()
  assert.deepEqual(sent.map(n=>n.id),[1,3])
  for(const notice of sent){assert.deepEqual(Object.keys(notice.message).sort(),['preference','type']);assert.deepEqual(notice.options,{frameId:0});assert.deepEqual(notice.message.preference,preference('midnight','low'))}
  f.data[api.APPEARANCE_KEY]={...preference('rose'),secret:'unexpected'}
  f.notify({[api.APPEARANCE_KEY]:{newValue:f.data[api.APPEARANCE_KEY]}});await flush()
  assert.deepEqual(sent.at(-1).message.preference,preference());assert.doesNotMatch(JSON.stringify(sent),/unexpected|secret/)
})

test('real content script accepts only worker theme updates; no extraction, provider requests, polling or frame remount', async () => {
  const script=await build({entryPoints:['src/content/contentScript.ts'],bundle:true,write:false,platform:'browser',format:'iife',define:{'import.meta.env':'{"DEV":false}'},plugins:[cssPlugin]})
  const f=domFixture(), sent=[], handlers=new Set();let observer, requests=0
  const runtime={id:extensionId,getURL:path=>`chrome-extension://${extensionId}/${path}`,onMessage:{addListener:fn=>handlers.add(fn),removeListener:fn=>handlers.delete(fn)},async sendMessage(m){sent.push(m);return m.type==='ARISTOTLE_WORKSPACE_HELLO'?{ok:true,ticket,appearance:preference('violet')}:{ok:true}}}
  const context=createContext({...f.globals,chrome:{runtime},URL,console,fetch(){requests++;throw Error('No provider request allowed')},MutationObserver:class{constructor(fn){this.callback=fn;observer=this}observe(){}disconnect(){}}})
  runInContext(script.outputFiles[0].text,context);await flush()
  const host=f.document.getElementById('aristotle-floating-root'),listener=[...handlers][0],worker={id:extensionId,url:`chrome-extension://${extensionId}/background.js`}
  listener({type:'ARISTOTLE_WORKSPACE_TOGGLE'},worker,()=>{});f.flushSaves();await flush()
  const frame=walk(host.shadowRoot).find(n=>n.tagName==='IFRAME'),count=sent.length
  listener({type:api.APPEARANCE_NOTICE,preference:preference('frost')},{...worker,tab:{id:1}},()=>{})
  listener({type:api.APPEARANCE_NOTICE,preference:{...preference('frost'),css:'unsafe'}},worker,()=>{})
  assert.equal(host.dataset.theme,'violet')
  let reply;listener({type:api.APPEARANCE_NOTICE,preference:preference('frost')},worker,value=>reply=value)
  assert.equal(reply.ok,true);assert.equal(host.dataset.theme,'frost')
  observer.callback([{target:host,type:'attributes'}]);f.document.fire('change',{target:host});await flush()
  assert.equal(sent.length,count);assert.equal(requests,0)
  assert.equal(walk(host.shadowRoot).find(n=>n.tagName==='IFRAME'),frame)
  assert.ok([...f.timers.values()].every(timer=>timer.delay===12000),'no source debounce or new work')
  runtime.id=undefined;f.window.fire('focus');assert.equal(handlers.size,0)
})

test('appearance connection lives outside React and cannot enter AI/cloud preference contracts', async () => {
  const connect=await readFile('src/appearance/connect.ts','utf8'),store=await readFile('src/appearance/preferenceStore.ts','utf8')
  assert.doesNotMatch(connect+store,/fetch\(|createRoot\(|location.reload|supabase|aiRequestHeaders|extractPageContent/)
  const cloud=await readFile('src/cloud/useCloud.ts','utf8'),ai=await readFile('src/ai/preferenceStore.ts','utf8')
  assert.doesNotMatch(cloud+ai,/APPEARANCE_KEY|aristotle_ui_appearance/)
  const entries=await Promise.all(['src/main.tsx','src/workspace/main.tsx'].map(path=>readFile(path,'utf8')))
  for(const entry of entries)assert.ok(entry.indexOf('connectExtensionAppearance(')<entry.indexOf('.render('))
  const settings=await readFile('src/components/AppearanceSettings.tsx','utf8')
  assert.match(settings,/aria-pressed=/);assert.match(settings,/aria-label="Theme"/);assert.match(settings,/role="alert"/)
})
