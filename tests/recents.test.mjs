import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const result = await build({ stdin: { resolveDir: process.cwd(), contents: `
  export * from './src/recents/model'
  export * from './src/recents/store'
  export * from './src/recents/capture'
  export { detectApp } from './src/skills/detect'
  export { conversationReducer, emptyConversation } from './src/ask/conversation'
  export { availableCommands, searchCommands } from './src/commands/registry'
` }, bundle: true, write: false, platform: 'node', format: 'esm' })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
const page = (url, pageType = 'generic_webpage', title = 'Example') => ({
  status:'connected',url,hostname:new URL(url).hostname,pageType,title,tabId:1,
})
const source = (url,pageType,title,content) => {
  const current=page(url,pageType,title)
  return api.recentSource(current,api.detectApp(current,content),content)
}
const capture = (base, extra={}) => ({...base, ...extra, contextSummary:{
  includeCurrentSource:true,includeProjectContext:false,includeMemory:false,
  savedInsightIds:[],memoryItems:[],selectionCount:0,
}})
function memoryDriver() {
  const values=new Map();let writes=0
  return {values,get writes(){return writes},
    driver:{get:async key=>values.get(key),set:async (key,value)=>{writes++;values.set(key,structuredClone(value))}}}
}

test('visiting a page only loads Recents; an explicit action creates one bounded session', async () => {
  const memory=memoryDriver(), store=api.createRecentSessionStore(memory.driver)
  const value=capture(source('https://example.com/article','article','Article'))
  await store.load()
  await store.touch(value)
  assert.equal(store.snapshot().sessions.length,0)
  assert.equal(memory.writes,0)
  await store.touch(value,'Ask')
  await store.flush()
  assert.equal(store.snapshot().sessions.length,1)
  assert.deepEqual(store.snapshot().sessions[0].activities,['Ask'])
  assert.equal(memory.writes,1)
  store.dispose()
})

test('logical YouTube, Gmail, GitHub, and product sources dedupe', async () => {
  const youtube=source('https://www.youtube.com/watch?v=KU9wIGeXD9U&t=4','youtube_video','Video')
  const short=source('https://youtu.be/KU9wIGeXD9U','youtube_video','Video')
  assert.equal(youtube.sourceKey,short.sourceKey)
  const gmail1=source('https://mail.google.com/mail/u/0/#inbox/FMfcgz123456789')
  const gmail2=source('https://mail.google.com/mail/u/0/#all/FMfcgz123456789')
  assert.equal(gmail1.sourceKey,gmail2.sourceKey)
  assert.notEqual(source('https://mail.google.com/mail/u/0/#inbox').sourceKey,gmail1.sourceKey)
  const gh1=source('https://github.com/acme/app/pull/42?diff=split')
  const gh2=source('https://github.com/acme/app/pull/42?tab=files')
  assert.equal(gh1.sourceKey,gh2.sourceKey)
  const productContent={status:'ready',content:{shopping:{product:{sourceId:'retailer:123'}}}}
  const p1=source('https://amazon.com/dp/B123?ref=a','ecommerce_product','Shoe',productContent)
  const p2=source('https://amazon.com/dp/B123?ref=b','ecommerce_product','Shoe',productContent)
  assert.equal(p1.sourceKey,p2.sourceKey)
  const store=api.createRecentSessionStore(memoryDriver().driver)
  await store.touch(capture(youtube),'Ask');await store.touch(capture(short),'Understand')
  assert.equal(store.snapshot().sessions.length,1)
  assert.deepEqual(store.snapshot().sessions[0].activities,['Ask','Understand'])
  store.dispose()
})

test('Recents persist across store recreation and restore Ask without resending', async () => {
  const memory=memoryDriver(), value=capture(source('https://example.com/work','generic_webpage','Work'),{
    askThread:{messages:[{id:'q',role:'user',content:'What matters?'},{id:'a',role:'assistant',content:'Two things.'}],questionCount:1},
    visualMode:'framework',activeProjectId:'project-1',projectName:'Project One',
  })
  const first=api.createRecentSessionStore(memory.driver)
  await first.touch(value,'Ask');await first.flush();first.dispose()
  const second=api.createRecentSessionStore(memory.driver)
  await second.load()
  const saved=second.snapshot().sessions[0]
  assert.equal(saved.visualMode,'framework')
  assert.equal(saved.activeProjectId,'project-1')
  assert.equal(saved.askThread.messages.length,2)
  const restored=api.conversationReducer(api.emptyConversation(saved.sourceKey),{
    type:'restore',sourceKey:saved.sourceKey,messages:saved.askThread.messages,
  })
  assert.equal(restored.messages[1].content,'Two things.')
  assert.equal(restored.pending.length,0)
  assert.equal(restored.activeId,undefined)
  second.dispose()
})

test('only whitelisted fields persist; Gmail bodies and secrets are not copied', () => {
  const gmail=source('https://mail.google.com/mail/u/0/#inbox/FMfcgz123456789')
  const raw=capture(gmail,{title:'Order for buyer@example.com',
    mainText:'PRIVATE RAW EMAIL BODY '.repeat(2000),
    askThread:{messages:[{id:'q',role:'user',content:'Summarize this thread. OTP: 123456 and token=supersecret and buyer@example.com'},
      {id:'a',role:'assistant',content:'Order enquiry. ' + 'raw body '.repeat(3000)}],questionCount:1},
  })
  const safe=api.sanitizeRecentCapture(raw)
  const stored=JSON.stringify(safe)
  assert.ok(!stored.includes('PRIVATE RAW EMAIL BODY'))
  assert.ok(!stored.includes('supersecret'))
  assert.ok(!safe.askThread.messages[0].content.includes('123456'))
  assert.ok(!stored.includes('buyer@example.com'))
  assert.ok(stored.length<3000)
})

test('GitHub Recents retain identity and bounded Ask summaries, not raw files', () => {
  const github=source('https://github.com/acme/private/blob/main/src/large.ts?token=secret')
  const safe=api.sanitizeRecentCapture(capture(github,{
    mainText:'RAW PRIVATE FILE '.repeat(2000),
    askThread:{messages:[{id:'a',role:'assistant',content:'explanation '.repeat(1000)}],questionCount:0},
  }))
  assert.equal(safe.sourceIdentity.githubRepo,'acme/private')
  assert.equal(safe.url.includes('token='),false)
  assert.ok(!JSON.stringify(safe).includes('RAW PRIVATE FILE'))
  assert.ok(safe.askThread.messages[0].content.length<=600)
})

test('LRU bounds sessions and protects pins; delete and clear affect only Recents', async () => {
  const memory=memoryDriver(), store=api.createRecentSessionStore(memory.driver,4)
  const bases=Array.from({length:5},(_,i)=>capture(source(`https://example.com/page-${i}`,'generic_webpage',`Page ${i}`)))
  await store.touch(bases[0],'Ask')
  const first=store.snapshot().sessions[0]
  assert.equal(await store.pin(first.id),true)
  for(let i=1;i<5;i++)await store.touch(bases[i],'Ask')
  assert.equal(store.snapshot().sessions.length,4)
  assert.equal(store.snapshot().sessions[0].id,first.id)
  assert.ok(!store.snapshot().sessions.some(s=>s.title==='Page 1'))
  const newest=store.snapshot().sessions.find(s=>s.title==='Page 4')
  await store.delete(newest.id)
  assert.ok(!store.snapshot().sessions.some(s=>s.id===newest.id))
  await store.clear();await store.flush()
  assert.equal(store.snapshot().sessions.length,0)
  assert.deepEqual([...memory.values.keys()],[api.RECENT_SESSIONS_KEY])
  store.dispose()
})

test('search and command palette use local metadata without network requests', () => {
  let network=0
  globalThis.fetch=()=>{network++;throw Error('unexpected network')}
  const item={...capture(source('https://github.com/acme/app/pull/42','generic_webpage','Risk review')),
    id:'one',activities:['Skill'],createdAt:1,updatedAt:1,lastOpenedAt:1,projectName:'Aristotle Development'}
  assert.equal(api.searchRecentSessions([item],'risk aristotle').length,1)
  const state={sourceKind:'web',sourceReady:false,hasSelection:false,hasTemporaryContext:false,
    hasProject:false,projectCount:0,hasAnalysis:false,hasTimeline:false,hasFramework:false,hasClaims:false,
    productReady:false,contextCount:0,recents:[{id:'one',title:'Risk review',app:'github'}]}
  const commands=api.availableCommands(state)
  assert.ok(commands.some(command=>command.id==='recents'))
  const match=api.searchCommands(commands,'risk review').find(command=>command.id==='recent:one')
  assert.ok(match)
  let restored=''
  match.execute({restoreRecent:id=>{restored=id}})
  assert.equal(restored,'one')
  assert.equal(network,0)
})
