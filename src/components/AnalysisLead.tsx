type Props = { label?: string; text: string }

export default function AnalysisLead({ label = 'TL;DR', text }: Props) {
  if (!text.trim()) return null
  return <div className="pb-2.5">
    <h3 className="ui-kicker text-indigo-200">{label}</h3>
    <p className="mt-1 break-words text-[12px] leading-[1.55] text-slate-200">{text}</p>
  </div>
}
