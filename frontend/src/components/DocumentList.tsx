import { FileX2, Inbox, Search } from 'lucide-react'
import { useMemo, useState, type KeyboardEvent } from 'react'
import { stageOf, type Doc, type Stage } from '../api'
import { formatBytes, formatMoney, formatRelative } from '../lib/format'
import { FileIcon } from './FileIcon'
import { StatusBadge } from './StatusBadge'

type Filter = 'all' | 'to_review' | 'reviewed' | 'active' | 'error'

const FILTERS: { id: Filter; label: string; match: (s: Stage) => boolean }[] = [
  { id: 'all', label: 'Todos', match: () => true },
  { id: 'to_review', label: 'Por revisar', match: (s) => s === 'to_review' },
  { id: 'reviewed', label: 'Revisados', match: (s) => s === 'reviewed' },
  { id: 'active', label: 'En curso', match: (s) => s === 'pending' || s === 'processing' },
  { id: 'error', label: 'Errores', match: (s) => s === 'error' },
]

interface Props {
  docs: Doc[]
  loading: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  now: number
  /** El administrador ve quién subió cada documento y puede buscar por esa persona */
  showOwner: boolean
}

export function DocumentList({ docs, loading, selectedId, onSelect, now, showOwner }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = FILTERS.find((f) => f.id === filter)!.match
    return docs.filter(
      (d) =>
        match(stageOf(d)) &&
        (!q ||
          d.filename.toLowerCase().includes(q) ||
          d.data?.vendor_name?.toLowerCase().includes(q) ||
          (showOwner && d.owner.full_name.toLowerCase().includes(q))),
    )
  }, [docs, query, filter, showOwner])

  // Navegación con flechas por la lista
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const i = visible.findIndex((d) => d.id === selectedId)
    const next = visible[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), visible.length - 1)]
    if (next) {
      onSelect(next.id)
      document.getElementById(`doc-${next.id}`)?.focus()
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border bg-white">
      <div className="space-y-3 border-b p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={showOwner ? 'Buscar por archivo, proveedor o empleado…' : 'Buscar por archivo o proveedor…'}
            aria-label="Buscar documentos"
            className="input py-2"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Filtrar por estado">
          {FILTERS.map((f) => {
            const n = docs.filter((d) => f.match(stageOf(d))).length
            const active = filter === f.id
            return (
              <button
                key={f.id}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
                <span className={`rounded-md px-1.5 tabular-nums ${active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{n}</span>
              </button>
            )
          })}
        </div>
      </div>

      {loading ? (
        <ul aria-busy className="divide-y">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 p-4">
              <span className="h-9 w-9 animate-pulse rounded-lg bg-slate-100" />
              <span className="flex-1 space-y-2">
                <span className="block h-3 w-2/3 animate-pulse rounded bg-slate-100" />
                <span className="block h-2.5 w-1/3 animate-pulse rounded bg-slate-100" />
              </span>
            </li>
          ))}
        </ul>
      ) : visible.length === 0 ? (
        <EmptyState hasDocs={docs.length > 0} />
      ) : (
        <ul className="max-h-[calc(100vh-26rem)] min-h-48 divide-y overflow-y-auto" onKeyDown={onKeyDown}>
          {visible.map((d) => {
            const selected = d.id === selectedId
            return (
              <li key={d.id}>
                <button
                  id={`doc-${d.id}`}
                  onClick={() => onSelect(d.id)}
                  aria-current={selected}
                  className={`relative flex w-full items-center gap-3 px-4 py-3 text-left transition ${
                    selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  {selected && <span className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-indigo-600" />}
                  <FileIcon contentType={d.content_type} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{d.filename}</span>
                    <span className="block text-xs text-slate-500">
                      {showOwner && <span className="font-medium text-slate-600">{d.owner.full_name} · </span>}
                      {d.data?.total != null ? (
                        <>
                          {d.data.vendor_name && <>{d.data.vendor_name} · </>}
                          <span className="tabular-nums">{formatMoney(d.data.total, d.data.currency)}</span>
                        </>
                      ) : (
                        formatBytes(d.size_bytes)
                      )}{' '}
                      · {formatRelative(d.created_at, now)}
                    </span>
                  </span>
                  <StatusBadge doc={d} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function EmptyState({ hasDocs }: { hasDocs: boolean }) {
  const Icon = hasDocs ? FileX2 : Inbox
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
        <Icon className="h-6 w-6" />
      </span>
      <p className="mt-4 text-sm font-medium">{hasDocs ? 'Nada coincide con el filtro' : 'Aún no hay documentos'}</p>
      <p className="mt-1 text-sm text-slate-500">
        {hasDocs ? 'Prueba con otra búsqueda o estado.' : 'Sube tu primera factura para empezar.'}
      </p>
    </div>
  )
}
