import { lazy, Suspense, useEffect, useState } from 'react'

const AISettings = lazy(() => import('./AISettings'))

export default function SettingsLauncher({ openRequest }: { openRequest?: number }) {
  const [loaded, setLoaded] = useState(false)
  const [localRequest, setLocalRequest] = useState(0)
  useEffect(() => { if (openRequest) setLoaded(true) }, [openRequest])
  if (!loaded) return <button type="button" aria-label="Aristotle settings" title="Aristotle settings"
    className="glass-soft min-h-8 rounded-lg px-2.5 py-1 text-[11px]"
    onClick={() => { setLocalRequest(value => value + 1); setLoaded(true) }}>Settings</button>
  return <Suspense fallback={<span role="status" className="text-[10px] text-slate-400">Opening settings…</span>}>
    <AISettings openRequest={(openRequest || 0) + localRequest} />
  </Suspense>
}
