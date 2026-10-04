import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
const result=await build({entryPoints:['src/apply/useApplyToContext.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'hook-fixture',setup(b){
  b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'fixture'}))
  b.onResolve({filter:/^\.\/client$/},a=>a.importer.endsWith('useApplyToContext.ts')?{path:'client',namespace:'fixture'}:undefined)
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='react'?`
  export const useRef = value => globalThis.__selectionHooks.ref(value);
  export const useState = value => globalThis.__selectionHooks.state(value);
  export const useEffect = (effect,deps) => globalThis.__selectionHooks.effect(effect,deps);
  export const useCallback = fn => fn;`:`export const requestApply = (request,signal) => globalThis.__selectionRequest(request,signal);`,loader:'js'}))
}}]})
const {useApplyToContext}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
function hooks(t){const slots=[],effects=[];let index=0
  globalThis.__selectionHooks={ref(value){const key=index++;return slots[key]??(slots[key]={current:value})},state(value){const key=index++;if(!(key in slots))slots[key]=value;return[slots[key],next=>slots[key]=typeof next==='function'?next(slots[key]):next]},effect(fn,deps){const key=index++,old=slots[key];if(!old||deps.some((d,i)=>d!==old.deps[i])){effects.push(()=>{old?.cleanup?.();slots[key]={deps,cleanup:fn()}})}}}
  const page={status:'connected',pageType:'article',url:'https://example.com/article',hostname:'example.com',title:'Article'}
  const render=(content,url=page.url)=>{index=0;const api=useApplyToContext({...page,url},content,{status:'idle'});while(effects.length)effects.shift()();return api}
  t.after(()=>{delete globalThis.__selectionHooks;delete globalThis.__selectionRequest})
  return {render}
}
test('selection Apply survives initial page extraction, preserves result/cache and aborts on source navigation',async t=>{
  const h=hooks(t);let resolve,signal,calls=0
  globalThis.__selectionRequest=(_request,s)=>{calls++;signal=s;return new Promise(r=>resolve=r)}
  const request={source:{sourceId:'selection:123',type:'insight'},projectId:'p1'}
  let api=h.render({status:'loading'}),pending=api.run(request,'Project')
  api=h.render({status:'ready',content:{url:'https://example.com/article',mainText:'Full page arrives'}})
  assert.equal(signal.aborted,false,'independent capture must survive full-page loading')
  resolve({summary:'Applied passage'});await pending
  api=h.render({status:'ready',content:{url:'https://example.com/article',mainText:'Full page changes'}})
  assert.equal(api.state.status,'ready');await api.run(request,'Project');assert.equal(calls,1)
  const pendingNext=api.run({...request,source:{sourceId:'selection:456',type:'insight'}},'Project')
  h.render({status:'loading'},'https://example.com/different');assert.equal(signal.aborted,true)
  resolve({summary:'Stale'});await pendingNext
  assert.equal(h.render({status:'loading'},'https://example.com/different').state.status,'idle')
})
test('ordinary Apply still aborts when its full-page evidence changes',async t=>{
  const h=hooks(t);let resolve,signal
  globalThis.__selectionRequest=(_r,s)=>{signal=s;return new Promise(r=>resolve=r)}
  const content={status:'ready',content:{url:'https://example.com/article',mainText:'First'}}
  const api=h.render(content),pending=api.run({source:{sourceId:'webpage:article',type:'article'}},'Project')
  h.render({status:'ready',content:{url:'https://example.com/article',mainText:'Changed'}})
  assert.equal(signal.aborted,true);resolve({summary:'Stale'});await pending
})
