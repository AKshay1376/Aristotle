import { useState } from 'react'
import type { useCloud } from '../cloud/useCloud'

type Cloud = ReturnType<typeof useCloud>
const labels = { local: 'Saved locally', syncing: 'Syncing...', synced: 'Synced',
  offline: 'Offline · saved locally', error: 'Sync failed' }

export default function CloudAccount({ cloud }: { cloud: Cloud }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [working, setWorking] = useState(false)

  const submit = async (register: boolean) => {
    if (!email.trim() || !password) { setMessage('Enter your email and password.'); return }
    setWorking(true)
    try {
      const result = await cloud.signIn(email.trim(), password, register)
      setMessage(result || '')
      if (!result) setOpen(false)
    } catch { setMessage('Sign-in failed. Try again.') }
    finally { setPassword(''); setWorking(false) }
  }

  return <div className="shrink-0 border-b border-white/[0.06] px-3.5 py-1.5 text-[10px] text-slate-400" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); setPassword('')
      event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus()
    }
  }}>
    <div className="flex items-center justify-between gap-2">
      <span aria-live="polite" className="min-w-0 truncate">{cloud.configured ? labels[cloud.status] : 'Saved locally · cloud setup needed'}</span>
      {cloud.configured && <button type="button" className="text-indigo-300 hover:text-indigo-100" onClick={() => {
        if (open) setPassword('')
        setOpen(!open)
      }}>
        <span className="block max-w-32 truncate">{cloud.email ? cloud.email : 'Sign in'}</span>
      </button>}
    </div>
    {cloud.error && <p role="alert" className="mt-1 text-amber-200">{cloud.error}</p>}
    {cloud.migration && <div className="mt-2 rounded-lg border border-indigo-300/15 bg-indigo-300/5 p-2.5 text-slate-300">
      <p>Import {cloud.migration.projects} local projects and {cloud.migration.insights} saved insights to this account?</p>
      <div className="mt-2 flex gap-3"><button type="button" className="text-indigo-200" onClick={() => void cloud.decideMigration(true)}>Import</button>
        <button type="button" className="text-slate-400" onClick={() => void cloud.decideMigration(false)}>Keep local</button></div>
    </div>}
    {open && <div className="mt-2 rounded-lg border border-white/[0.08] bg-[var(--at-surface)] p-2.5">
      {cloud.userId ? <div className="flex gap-4"><button type="button" onClick={() => void cloud.syncNow()} className="text-indigo-200">Sync now</button>
        <button type="button" onClick={() => { setPassword(''); void cloud.signOut() }} className="text-slate-300">Sign out</button></div> :
        <div className="space-y-2">
          <input aria-label="Email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)}
            placeholder="Email" className="w-full rounded-md border border-white/10 bg-[var(--at-bg)] px-2 py-1.5 text-slate-100 outline-none" />
          <input aria-label="Password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)}
            placeholder="Password" className="w-full rounded-md border border-white/10 bg-[var(--at-bg)] px-2 py-1.5 text-slate-100 outline-none" />
          <div className="flex gap-4"><button disabled={working} type="button" onClick={() => void submit(false)} className="text-indigo-200 disabled:opacity-50">Sign in</button>
            <button disabled={working} type="button" onClick={() => void submit(true)} className="text-slate-300 disabled:opacity-50">Create account</button></div>
        </div>}
      {message && <p role="status" className="mt-2 text-amber-200">{message}</p>}
    </div>}
  </div>
}
