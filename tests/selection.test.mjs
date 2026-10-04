import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { domFixture, Node, walk } from './fixtures/workspaceDom.mjs'
const css = { name:'css',setup(b) { b.onResolve({filter:/\.css\?inline$/},a=>({path:resolve(a.resolveDir,a.path.split('?')[0]),namespace:'css'})); b.onLoad({filter:/.*/,namespace:'css'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'})) } }
const result = await build({ stdin:{resolveDir:process.cwd(),contents:`
export * from './src/selection/types'; export * from './src/selection/capture'; export * from './src/selection/toolbar';
export * from './src/selection/context'; export * from './src/workspace/mountFloatingWorkspace';
export * from './src/content/extensionContext'; export * from './src/content/uiIsolation';
export * from './src/ask/validation'; export * from './server/ask'; export * from './src/saved/storage';
export * from './src/apply/create'; export * from './src/apply/validation'; export * from './src/projects/activeProject';
export * from './src/knowledge/validation'; export * from './extension/floatingWorkspace';
`},bundle:true,write:false,platform:'node',format:'esm',plugins:[css] })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
const id='12345678-1234-4123-8123-123456789abc', extensionId='a'.repeat(32)
const snippet=overrides=>({id,text:'Creative diversification reduces campaign fatigue.',sourceId:'webpage:https://example.com/source',sourceType:'article',sourceTitle:'Campaign guide',url:'https://example.com/source',capturedAt:1234567,...overrides})
function fixture(t) {
  const f=domFixture(), globals={...f.globals,NodeFilter:{SHOW_TEXT:4,SHOW_ELEMENT:1},getComputedStyle:()=>({display:'block',visibility:'visible'})}
  const original=Object.fromEntries(Object.keys(globals).map(k=>[k,globalThis[k]]));Object.assign(globalThis,globals)
  const p=new Node('p'),text={nodeType:3,nodeValue:snippet().text,parentElement:p,getRootNode:()=>f.document}
  p.children.push(text);f.document.body.append(p)
  p.closest=selector=>selector.includes('p,li')?p:Node.prototype.closest.call(p,selector);p.matches=()=>false
  f.document.body.matches=()=>false
  f.document.createTreeWalker=(root,filter)=>{const nodes=filter===4?[text]:[];let i=0;return {nextNode:()=>nodes[i++]??null}}
  const range={commonAncestorContainer:text,intersectsNode:()=>true,getBoundingClientRect:()=>({left:100,right:400,top:80,bottom:110,width:300,height:30})}
  let current={isCollapsed:false,rangeCount:1,anchorNode:text,focusNode:text,toString:()=>text.nodeValue,getRangeAt:()=>range}
  f.window.getSelection=()=>current
  t.after(()=>Object.assign(globalThis,original))
  const flush=()=>{for(const [key,timer]of [...f.timers])if(timer.delay===100){f.timers.delete(key);timer.fn()}}
  return {...f,p,text,range,flush,setSelection:s=>current=s,select(){f.document.fire('selectionchange');flush()}}
}
test('meaningful threshold rejects empty, whitespace, tiny and oversized captures',()=>{
  for(const value of ['', '   ', 'abc', 'hi you', 'x'.repeat(8001)])assert.equal(api.meaningfulSelection(value),false)
  assert.equal(api.meaningfulSelection('two meaningful words'),true)
  assert.equal(api.meaningfulSelection('abcdefgh'),true)
})
test('capture normalizes multiline text with independent serializable source metadata and no guessed timestamp',t=>{
  const f=fixture(t);f.text.nodeValue='Creative\n diversification   reduces fatigue.'
  const capture=api.captureSelection(f.window.getSelection())
  assert.equal(capture.context.text,'Creative diversification reduces fatigue.')
  assert.equal(capture.context.sourceTitle,'Test source');assert.equal(capture.context.timestampSeconds,undefined)
  assert.ok(api.validateSelection(JSON.parse(JSON.stringify(capture.context))))
  assert.equal('anchorNode' in capture.context,false)
})
test('collapsed, editable, protected, own-shadow and ranges crossing sensitive content are rejected',t=>{
  const f=fixture(t),s=f.window.getSelection()
  assert.equal(api.captureSelection({...s,isCollapsed:true}),undefined)
  assert.equal(api.captureSelection(s,'chrome://extensions'),undefined)
  const root=new Node();root.id='aristotle-floating-root';root.append(f.p)
  assert.equal(api.captureSelection(s),undefined)
  root.children=[];f.p.parentElement=f.document.body
  f.p.closest=()=>new Node('input');assert.equal(api.captureSelection(s),undefined)
  f.p.closest=()=>null;f.range.commonAncestorContainer=f.p
  const field=new Node('input');field.closest=()=>field
  f.document.createTreeWalker=()=>{let first=true;return {nextNode:()=>first?(first=false,field):null}}
  assert.equal(api.captureSelection(s),undefined)
})
test('positions above/below, clamps edges and zoomed visual viewport',()=>{
  for(const width of [180,280,320,420])for(const rect of [{left:0,right:10,top:0,bottom:10},{left:1000,right:1200,top:900,bottom:950}]){
    const point=api.selectionPosition(rect,Math.min(280,width-16),60,{width,height:200,left:20,top:30})
    assert.ok(point.x>=28&&point.x+Math.min(280,width-16)<=width+12);assert.ok(point.y>=38&&point.y+60<=222)
  }
  assert.equal(api.selectionPosition({left:100,right:200,top:100,bottom:110},100,30,{width:400,height:300}).y,62)
})
test('toolbar opens once, remains local, preserves Copy and uses native focusable buttons',t=>{
  const f=fixture(t),host=new Node();host.id='aristotle-floating-root';f.document.body.append(host)
  const shadow=host.attachShadow({mode:'open'}),actions=[]
  const toolbar=api.mountSelectionToolbar(shadow,{isValid:()=>true},command=>actions.push(command),()=>{})
  f.select();f.select()
  assert.equal(shadow.children.length,1);assert.equal(shadow.children[0].hidden,false);assert.equal(actions.length,0)
  const buttons=walk(shadow).filter(n=>n.tagName==='BUTTON');assert.equal(buttons[0].textContent,'✦ Ask')
  assert.ok(buttons.every(b=>b.type==='button'&&b.attributes['aria-label']))
  for(const key of ['c','C','Tab'])assert.equal(f.document.fire('keydown',{key,ctrlKey:true,composedPath:()=>[f.p]}).defaultPrevented,false)
  buttons[0].fire('click');assert.equal(actions[0].action,'ask');assert.equal(actions[0].context.text,snippet().text)
  assert.equal(shadow.children[0].hidden,true);toolbar.destroy();assert.equal(shadow.children.length,0)
})

test('Add to Context is a validated explicit action in More and selection alone dispatches nothing',t=>{
  const f=fixture(t),shadow=new Node('#shadow'),actions=[]
  const toolbar=api.mountSelectionToolbar(shadow,{isValid:()=>true},command=>actions.push(command),()=>{})
  f.select()
  assert.equal(actions.length,0)
  const more=walk(shadow).find(n=>n.attributes['aria-label']==='More selected text actions')
  more.fire('click')
  assert.equal(more.attributes['aria-expanded'],'true')
  const add=walk(shadow).find(n=>n.textContent==='Add to Context')
  assert.ok(add)
  add.fire('click')
  assert.equal(actions.length,1)
  assert.equal(actions[0].action,'add_to_context')
  assert.equal(actions[0].context.text,snippet().text)
  assert.equal(api.validateSelectionCommand(actions[0]).action,'add_to_context')
  assert.equal(shadow.children[0].hidden,true)
  toolbar.destroy()
})
test('outside completion, scroll, Escape, collapse and SPA source changes dismiss; cleanup stops callbacks',t=>{
  const f=fixture(t),shadow=new Node('#shadow');let changes=0
  const toolbar=api.mountSelectionToolbar(shadow,{isValid:()=>true},()=>{},()=>changes++)
  f.select();f.window.fire('scroll');assert.equal(shadow.children[0].hidden,true)
  f.document.fire('pointerdown',{composedPath:()=>[f.p]});f.document.fire('pointerup');f.flush()
  assert.equal(shadow.children[0].hidden,false)
  f.document.fire('keydown',{key:'Escape',composedPath:()=>[f.p]});assert.equal(shadow.children[0].hidden,true)
  f.document.fire('pointerdown',{composedPath:()=>[f.p]});f.document.fire('pointerup');f.flush()
  f.setSelection(null);f.select();assert.equal(shadow.children[0].hidden,true)
  location.href='https://example.com/other';toolbar.checkSource();assert.equal(changes,1)
  f.window.fire('yt-navigate-start');assert.equal(changes,2)
  toolbar.destroy();assert.equal(f.timers.size,0)
  for(const target of [f.document,f.window,f.window.visualViewport])for(const set of target.listeners.values())assert.equal(set.size,0)
})
test('narrow view collapses secondary actions and toolbar remains excluded from extraction mutations',t=>{
  const f=fixture(t),host=new Node();host.id='aristotle-floating-root';const shadow=host.attachShadow({mode:'open'})
  f.window.visualViewport.width=280
  const toolbar=api.mountSelectionToolbar(shadow,{isValid:()=>true},()=>{},()=>{});f.select()
  assert.equal(shadow.children[0].dataset.narrow,'true');assert.equal(shadow.children[0].style.maxWidth,'264px')
  assert.equal(api.isAristotleNode(shadow.children[0]),true)
  assert.equal(api.isAristotleMutation({type:'childList',target:shadow.children[0],addedNodes:[],removedNodes:[]}),true)
  toolbar.destroy()
})
test('extension invalidation cleans selection listeners, timer and shell without repeated runtime calls',t=>{
  const f=fixture(t);let cleanup=0,valid=true
  const runtime={get id(){if(!valid)throw Error('Extension context invalidated.');return extensionId},sendMessage:async()=>({})}
  let toolbar
  const guard=api.createExtensionContextGuard(runtime,()=>{cleanup++;toolbar.destroy()})
  toolbar=api.mountSelectionToolbar(new Node('#shadow'),guard,()=>{},()=>{})
  f.document.fire('selectionchange');valid=false;f.flush();assert.equal(cleanup,1)
  guard.isValid();guard.isValid();assert.equal(cleanup,1);assert.equal(f.timers.size,0)
})
test('unique transcript match grounds timestamp; missing/repeated text never invents playback time',()=>{
  const capture=snippet({sourceType:'youtube',videoId:'KU9wIGeXD9U',timestampSeconds:999})
  assert.equal(api.groundSelection(capture,{status:'loading'},[{text:capture.text,start:42}]).timestampSeconds,42)
  assert.equal(api.groundSelection(capture,{status:'loading'},[{text:'Other content',start:42}]).timestampSeconds,undefined)
  assert.equal(api.groundSelection(capture,{status:'loading'},[{text:capture.text,start:42},{text:capture.text,start:100}]).timestampSeconds,undefined)
})
test('selection requests use bounded passage, validate unchanged contracts and preserve source references',async()=>{
  const selected=snippet({heading:'Creative strategy',anchorId:'creative',surroundingText:'Nearby evidence.'})
  const request={question:'Explain this selected text in context.',source:api.selectionAskSource(selected),selectionContext:selected}
  assert.ok(api.validateAskRequest(request))
  assert.equal(api.validateAskRequest({...request,source:{...request.source,mainText:'Entire page substituted'}}),undefined)
  let calls=0
  const answer=await api.answerQuestion(request,{modelName:'fake',async generate(system,input){calls++;assert.match(system,/selected a passage/);assert.match(system,/technical meaning/);const value=JSON.parse(input);assert.equal(value.selectedPassage,selected.text);assert.equal(value.nearbySourceContext,'Nearby evidence.');return {answer:'Selected text says: reduce fatigue. Context: the nearby source explains why.',sections:['Creative strategy']}}},new AbortController().signal)
  assert.equal(calls,1);assert.equal(answer.sections[0].anchorId,'creative')
})
test('Save retains plain passage, source metadata and capture time without automatic Project link; duplicate captures deduplicate',()=>{
  const capture=snippet({heading:'Creative strategy',anchorId:'creative'})
  const draft=api.selectionDraft(capture)
  const parsed=api.parseSavedInsights([{...draft,id:'saved',createdAt:Date.now()}])[0]
  assert.equal(parsed.source.heading,'Creative strategy');assert.equal(parsed.source.anchorId,'creative');assert.equal(parsed.source.capturedAt,capture.capturedAt)
  assert.equal(parsed.projectIds,undefined);assert.match(parsed.content,/Creative diversification/)
  assert.equal(api.insightFingerprint(draft),api.insightFingerprint(api.selectionDraft({...capture,id:crypto.randomUUID(),capturedAt:999999})))
})
test('Apply reuses active Project default and bounded selected content; stale source rejected',()=>{
  const project={id:'p1',name:'Campaign project',goals:['Improve creatives'],createdAt:1,updatedAt:1}
  assert.equal(api.defaultApplyProject(project,false),project);assert.equal(api.defaultApplyProject(undefined,false),undefined)
  const capture=snippet(),page={url:capture.url,status:'connected',title:capture.sourceTitle,pageType:'article',hostname:'example.com'}
  const request=api.createApplyRequest({kind:'selection',context:capture},project,page,{status:'loading'},{status:'idle'},{status:'idle'},[])
  assert.equal(request.projectId,'p1');assert.equal(request.sourceContent,capture.text);assert.equal(request.segments,undefined)
  assert.ok(api.validateApplyRequest(request));assert.throws(()=>api.createApplyRequest({kind:'selection',context:capture},project,{...page,url:'https://example.com/other'},{status:'loading'},{status:'idle'},{status:'idle'},[]),/source changed/)
})
test('Visualize deterministically uses existing representation and only grounded/applicable modes',()=>{
  const data=api.selectionVisualization(snippet({heading:'Creative strategy',anchorId:'creative'}))
  assert.ok(api.validateVisualization(data,data.references));assert.ok(api.availableModes(data).includes('cards'))
  assert.equal(api.availableModes(data).includes('process'),false);assert.equal(api.availableModes(data).includes('framework'),false)
  assert.equal(data.references[0].anchorId,'creative')
})
test('explicit host action queues once until private frame ready; selection alone sends no content',async t=>{
  const f=fixture(t),messages=[];globalThis.chrome={runtime:{id:extensionId,getURL:p=>`chrome-extension://${extensionId}/${p}`}}
  t.after(()=>delete globalThis.chrome)
  const workspace=api.mountFloatingWorkspace({isValid:()=>true,run:fn=>fn(),request:async msg=>{messages.push(msg);return msg.type==='ARISTOTLE_WORKSPACE_HELLO'?{ok:true,ticket:id}:{ok:true}}})
  await new Promise(r=>setImmediate(r));f.select()
  assert.equal(messages.some(m=>JSON.stringify(m).includes(snippet().text)),false)
  const host=f.document.getElementById('aristotle-floating-root'),buttons=walk(host.shadowRoot).filter(n=>n.tagName==='BUTTON')
  buttons.find(n=>n.textContent==='✦ Ask').fire('click')
  assert.equal(workspace.state().displayMode,'compact')
  assert.equal(messages.filter(m=>m.type==='ARISTOTLE_WORKSPACE_SELECTION').length,0)
  workspace.frameReady(id);await new Promise(r=>setImmediate(r))
  assert.equal(messages.filter(m=>m.type==='ARISTOTLE_WORKSPACE_SELECTION').length,1)
  location.href='https://example.com/other';workspace.sourceChanged();await new Promise(r=>setImmediate(r))
  assert.equal(messages.filter(m=>m.type==='ARISTOTLE_WORKSPACE_SELECTION_CLEAR').length,1);workspace.destroy()
})
test('malformed commands and unbounded/private extension URL contexts are rejected',()=>{
  for(const bad of [{...snippet(),url:'chrome://settings'},{...snippet(),text:'tiny'},{...snippet(),surroundingText:'x'.repeat(2001)},{...snippet(),privateData:'unexpected'}])assert.equal(api.validateSelection(bad),undefined)
  assert.equal(api.validateSelectionCommand({action:'execute',context:snippet()}),undefined)
  assert.ok(api.validateSelectionCommand({action:'ask',context:snippet()}))
})
test('owned Escape dismisses selection controls without hiding the workspace or intercepting Tab/Copy',t=>{
  const f=fixture(t),host=new Node();host.id='aristotle-floating-root';const shadow=host.attachShadow({mode:'open'})
  const toolbar=api.mountSelectionToolbar(shadow,{isValid:()=>true},()=>{},()=>{});f.select()
  const button=walk(shadow).find(n=>n.tagName==='BUTTON')
  for(const value of [{key:'Tab'},{key:'Tab',shiftKey:true},{key:'c',metaKey:true},{key:'c',ctrlKey:true}])assert.equal(f.document.fire('keydown',{...value,composedPath:()=>[button]}).defaultPrevented,false)
  let stopped=false
  const event=f.document.fire('keydown',{key:'Escape',composedPath:()=>[button],stopPropagation(){stopped=true}})
  assert.equal(event.defaultPrevented,true);assert.equal(stopped,true);assert.equal(shadow.children[0].hidden,true)
  assert.equal(host.isConnected,true);toolbar.destroy()
})
test('bounded nearby context excludes CSS-hidden text and wrapped article headings remain grounded',t=>{
  const f=fixture(t),hidden=new Node('span');hidden.parentElement=f.p
  const secret={nodeType:3,nodeValue:'Hidden private source text',parentElement:hidden,getRootNode:()=>f.document}
  globalThis.getComputedStyle=e=>({display:e===hidden?'none':'block',visibility:'visible'})
  f.document.createTreeWalker=(_root,filter)=>{const nodes=filter===4?[f.text,secret]:[];let i=0;return{nextNode:()=>nodes[i++]??null}}
  const heading=new Node('h2');heading.id='real-heading';heading.textContent='Real heading'
  const wrapper=new Node('div');wrapper.matches=()=>false;wrapper.querySelector=()=>heading
  f.p.previousElementSibling=wrapper
  const captured=api.captureSelection(f.window.getSelection()).context
  assert.equal(captured.heading,'Real heading');assert.equal(captured.anchorId,'real-heading')
  assert.equal(JSON.stringify(captured).includes(secret.nodeValue),false)
})
test('a late invalid authorization removes the newly mounted shell and all selection listeners',async t=>{
  const f=fixture(t);globalThis.chrome={runtime:{id:extensionId,getURL:p=>p}};t.after(()=>delete globalThis.chrome)
  let valid=true,complete
  const pending=new Promise(resolve=>complete=resolve)
  const workspace=api.mountFloatingWorkspace({isValid:()=>valid,run:fn=>fn(),request:async()=>pending})
  valid=false;complete(undefined);await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.document.getElementById('aristotle-floating-root'),undefined)
  assert.equal(f.timers.size,0);workspace.destroy()
  for(const target of [f.document,f.window,f.window.visualViewport])for(const set of target.listeners.values())assert.equal(set.size,0)
})
test('worker sends explicit selections only to the authorized private document; spoofed/stale/oversized commands rejected',async t=>{
  const previous=globalThis.chrome,session={},sent=[],broadcast=[];let handler
  globalThis.chrome={runtime:{id:extensionId,onMessage:{addListener:fn=>handler=fn},sendMessage:async m=>broadcast.push(m)},
    storage:{session:{get:async k=>({[k]:session[k]}),set:async v=>Object.assign(session,structuredClone(v)),remove:async()=>{}},local:{get:async()=>({})}},
    tabs:{get:async()=>({url:'https://example.com/source'}),onRemoved:{addListener(){}},sendMessage:async(tabId,message,options)=>{sent.push({tabId,message,options});return {ok:true,mode:'compact'}}}}
  t.after(()=>globalThis.chrome=previous);api.installFloatingMessages()
  const host={id:extensionId,frameId:0,documentId:'source-document',url:'https://example.com/source',tab:{id:5,windowId:1}}
  const send=(message,sender=host)=>new Promise(resolve=>{if(handler(message,sender,resolve)!==true)resolve(undefined)})
  const hello=await send({type:'ARISTOTLE_WORKSPACE_HELLO'})
  const frame={...host,frameId:3,documentId:'private-document',url:`chrome-extension://${extensionId}/floating.html?ticket=${hello.ticket}`}
  await send({type:'ARISTOTLE_WORKSPACE_FRAME'},frame)
  const message={type:'ARISTOTLE_WORKSPACE_SELECTION',ticket:hello.ticket,sequence:1,command:{action:'ask',context:snippet()}}
  assert.equal((await send(message)).ok,true)
  assert.equal(sent.at(-1).options.documentId,'private-document');assert.equal(sent.at(-1).message.command.context.text,snippet().text)
  const add={...message,sequence:2,command:{action:'add_to_context',context:snippet()}}
  assert.equal((await send(add)).ok,true)
  assert.equal(sent.at(-1).message.command.action,'add_to_context')
  assert.equal(broadcast.length,0,'selected content must never broadcast')
  for(const sender of [{...host,id:'other'},{...host,frameId:2},{...host,documentId:'old-source'},frame])assert.equal((await send(message,sender)).ok,false)
  for(const bad of [{...message,ticket:id},{...message,sequence:0},{...message,command:{action:'ask',context:snippet({url:'https://example.com/other'})}},{...message,command:{action:'ask',context:snippet({text:'x'.repeat(9000)})}}])assert.equal((await send(bad)).ok,false)
  assert.equal((await send({type:'ARISTOTLE_WORKSPACE_SELECTION_CLEAR',ticket:hello.ticket,sequence:3})).ok,true)
  assert.equal(sent.at(-1).message.command,undefined)
})
