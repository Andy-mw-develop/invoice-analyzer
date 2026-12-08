import { CircleAlert, CircleCheck, Clock, LoaderCircle, ScanEye } from 'lucide-react'
import { stageOf, type Doc, type Stage } from '../api'

const STAGE: Record<Stage, { label: string; className: string; Icon: typeof Clock; spin?: boolean }> = {
  pending: { label: 'En cola', className: 'bg-slate-100 text-slate-600 ring-slate-500/15', Icon: Clock },
  processing: { label: 'Procesando', className: 'bg-amber-50 text-amber-700 ring-amber-600/20', Icon: LoaderCircle, spin: true },
  to_review: { label: 'Por revisar', className: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20', Icon: ScanEye },
  reviewed: { label: 'Revisado', className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', Icon: CircleCheck },
  error: { label: 'Error', className: 'bg-rose-50 text-rose-700 ring-rose-600/20', Icon: CircleAlert },
}

export function StatusBadge({ doc }: { doc: Doc }) {
  const { label, className, Icon, spin } = STAGE[stageOf(doc)]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>
      <Icon className={`h-3.5 w-3.5 ${spin ? 'animate-spin' : ''}`} strokeWidth={2.25} />
      {label}
    </span>
  )
}
