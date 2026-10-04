import type { HistoryStats } from '../shopping/tracking/history'

export default function PriceHistoryChart({ stats, currency }: { stats: HistoryStats; currency: string }) {
  if (stats.points.length < 2) return <p className="mt-2 text-[10px] text-slate-500">History is still being collected.</p>
  const values = stats.points.map((item) => item.amount)
  const low = Math.min(...values), high = Math.max(...values)
  const start = stats.points[0].at, end = stats.points.at(-1)!.at
  const coordinates = stats.points.map((point, index) => {
    const x = end === start ? index / Math.max(1, stats.points.length - 1) * 100 : (point.at - start) / (end - start) * 100
    const y = high === low ? 24 : 43 - (point.amount - low) / (high - low) * 37
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return <svg viewBox="0 0 100 48" preserveAspectRatio="none" role="img"
    aria-label={`Price history: ${stats.points.length} observations, ${currency} ${low} to ${currency} ${high}`}
    className="mt-2 h-12 w-full overflow-visible rounded-md bg-white/[0.025]">
    <polyline points={coordinates} fill="none" stroke="var(--at-accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    {stats.points.map((point, index) => {
      const [x, y] = coordinates.split(' ')[index].split(',').map(Number)
      return <circle key={`${point.at}:${index}`} cx={x} cy={y} r="1.5" fill={/out.of.stock|unavailable/i.test(point.availability ?? '') ? 'var(--at-warning)' : 'var(--at-accent)'}>
        <title>{`${new Date(point.at).toLocaleString()} · ${currency} ${point.amount.toLocaleString()}${point.availability ? ` · ${point.availability}` : ''}`}</title>
      </circle>
    })}
  </svg>
}
