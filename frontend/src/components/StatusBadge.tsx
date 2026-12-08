import { CircleAlert, CircleCheck, Clock, LoaderCircle } from 'lucide-react'
import type { Status } from '../api'

const STATUS: Record<Status, { label: string; className: string; Icon: typeof Clock; spin?: boolean }> = {
  pending: { label: 'En cola', className: 'bg-slate-100 text-slate-600 ring-slate-500/15', Icon: Clock },
  processing: { label: 'Procesando', className: 'bg-amber-50 text-amber-700 ring-amber-600/20', Icon: LoaderCircle, spin: true },
  completed: { label: 'Completado', className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', Icon: CircleCheck },
  error: { label: 'Error', className: 'bg-rose-50 text-rose-700 ring-rose-600/20', Icon: CircleAlert },
}

export function StatusBadge({ status }: { status: Status }) {
  const { label, className, Icon, spin } = STATUS[status]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>
      <Icon className={`h-3.5 w-3.5 ${spin ? 'animate-spin' : ''}`} strokeWidth={2.25} />
      {label}
    </span>
  )
}
