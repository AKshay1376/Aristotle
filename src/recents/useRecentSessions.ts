import { useEffect, useRef, useState } from 'react'
import type { RecentActivity, RecentCapture } from './model'
import { recentSessionStore, searchRecentSessions } from './store'

export function useRecentSessions(capture:RecentCapture|undefined) {
  const store=recentSessionStore()
  const [state,setState]=useState(store.snapshot())
  const [activeKey,setActiveKey]=useState<string>()
  const previousKey=useRef<string|undefined>(undefined)
  const latest=useRef(capture);latest.current=capture
  // Only active, meaningful sessions need change tracking on every App render.
  const serialized=activeKey && activeKey===capture?.sourceKey ? JSON.stringify(capture) : ''
  useEffect(()=>{const off=store.subscribe(()=>setState(store.snapshot()));void store.load();return off},[store])
  useEffect(()=>{
    if(activeKey && activeKey===capture?.sourceKey) void store.touch(capture)
  },[activeKey,serialized,store])
  useEffect(()=>{
    if(previousKey.current && previousKey.current!==capture?.sourceKey && activeKey===previousKey.current)
      void store.flush()
    previousKey.current=capture?.sourceKey
    setActiveKey(undefined)
  },[capture?.sourceKey,store])
  useEffect(()=>{
    const onPageHide=()=>{void store.flush()}
    window.addEventListener('pagehide',onPageHide)
    return()=>window.removeEventListener('pagehide',onPageHide)
  },[store])
  const mark=(activity:RecentActivity)=>{
    const value=latest.current
    if(!value)return
    setActiveKey(value.sourceKey)
    void store.touch(value,activity)
  }
  return { ...state,mark,open:store.open,pin:store.pin,delete:store.delete,clear:store.clear,
    search:(query:string)=>searchRecentSessions(store.snapshot().sessions,query) }
}
