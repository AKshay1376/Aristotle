import type { ReactNode } from 'react'

type Props = {
  title: string
  count: number
  children: ReactNode
  initiallyOpen?: boolean
}

export default function AnalysisSection({ title, count, children, initiallyOpen = false }: Props) {
  if (count === 0) return null

  return (
    <details open={initiallyOpen} className="group border-t border-white/[0.07]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300 hover:text-slate-100 focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          <span>{title}</span>
          <span aria-hidden="true" className="text-indigo-300/60">·</span>
          <span className="tabular-nums text-slate-400">{count}</span>
        </span>
        <span aria-hidden="true" className="text-sm font-normal leading-none text-slate-500 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="divide-y divide-white/[0.05] pb-1">
        {children}
      </div>
    </details>
  )
}
