import { CircleAlert, CircleCheck, Files, LoaderCircle } from 'lucide-react'
import type { Doc } from '../api'

export function StatsRow({ docs, loading }: { docs: Doc[]; loading: boolean }) {
  const count = (pred: (d: Doc) => boolean) => docs.filter(pred).length
  const stats = [
    { label: 'Documentos', value: docs.length, Icon: Files, tone: 'text-indigo-600 bg-indigo-50' },
    { label: 'Completados', value: count((d) => d.status === 'completed'), Icon: CircleCheck, tone: 'text-emerald-600 bg-emerald-50' },
    {
      label: 'En curso',
      value: count((d) => d.status === 'pending' || d.status === 'processing'),
      Icon: LoaderCircle,
      tone: 'text-amber-600 bg-amber-50',
    },
    { label: 'Con error', value: count((d) => d.status === 'error'), Icon: CircleAlert, tone: 'text-rose-600 bg-rose-50' },
  ]

  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map(({ label, value, Icon, tone }) => (
        <div key={label} className="flex items-center gap-3.5 rounded-2xl border bg-white p-4">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="text-xl font-semibold tracking-tight tabular-nums">
              {loading ? <span className="my-1.5 block h-5 w-8 animate-pulse rounded bg-slate-100" /> : value}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  )
}
