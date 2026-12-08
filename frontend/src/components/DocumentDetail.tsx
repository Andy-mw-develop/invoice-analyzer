import { Check, Copy, ExternalLink, FileSearch, ScanText, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, ApiError, type Doc, type Status } from '../api'
import { formatBytes, formatDateTime } from '../lib/format'
import { FileIcon } from './FileIcon'
import { Avatar } from './Header'
import { FormError, Modal, ModalActions } from './Modal'
import { StatusBadge } from './StatusBadge'

type Tab = 'preview' | 'text'

interface Props {
  doc: Doc | undefined
  showOwner: boolean
  /** Solo se pasa para administradores */
  onDelete?: (doc: Doc) => Promise<void>
}

export function DocumentDetail({ doc, showOwner, onDelete }: Props) {
  if (!doc) {
    return (
      <div className="flex h-full min-h-96 flex-col items-center justify-center rounded-2xl border border-dashed bg-white/60 p-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-500">
          <FileSearch className="h-7 w-7" />
        </span>
        <p className="mt-4 font-medium">Selecciona un documento</p>
        <p className="mt-1 max-w-xs text-sm text-slate-500">
          Verás el archivo original junto al texto extraído. Usa ↑ ↓ para moverte por la lista.
        </p>
      </div>
    )
  }
  // key: al cambiar de documento se reinicia el estado (pestaña, "copiado"…)
  return <Detail key={doc.id} doc={doc} showOwner={showOwner} onDelete={onDelete} />
}

function Detail({ doc, showOwner, onDelete }: Props & { doc: Doc }) {
  const [tab, setTab] = useState<Tab>('preview')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const isPdf = doc.content_type === 'application/pdf'

  return (
    <article className="flex animate-fade-in flex-col overflow-hidden rounded-2xl border bg-white lg:h-[calc(100vh-12rem)]">
      <header className="flex items-start gap-3.5 border-b p-5">
        <FileIcon contentType={doc.content_type} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate font-semibold tracking-tight">{doc.filename}</h2>
            <StatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {isPdf ? 'PDF' : 'Imagen'} · {formatBytes(doc.size_bytes)} · Subido el {formatDateTime(doc.created_at)}
          </p>
          {showOwner && (
            <p className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <Avatar name={doc.owner.full_name} size="sm" />
              Subido por <span className="font-medium text-slate-800">{doc.owner.full_name}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <a
            href={api.fileUrl(doc.id)}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:inline-flex"
          >
            <ExternalLink className="h-4 w-4" />
            Abrir
          </a>
          {onDelete && (
            <button
              onClick={() => setConfirmDelete(true)}
              aria-label="Eliminar documento"
              title="Eliminar documento"
              className="grid h-8.5 w-8.5 place-items-center rounded-lg border text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {confirmDelete && onDelete && (
        <DeleteDialog doc={doc} onDelete={onDelete} onClose={() => setConfirmDelete(false)} />
      )}

      <Timeline status={doc.status} />

      {doc.status === 'error' && (
        <p className="mx-5 mt-4 rounded-lg bg-rose-50 px-3 py-2.5 font-mono text-xs text-rose-700 ring-1 ring-rose-600/10 ring-inset">
          {doc.error_message}
        </p>
      )}

      <div className="flex gap-1 border-b px-5 pt-3" role="tablist">
        {(
          [
            ['preview', 'Vista previa'],
            ['text', 'Texto extraído'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 pb-2.5 text-sm font-medium transition ${
              tab === id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-80 flex-1 overflow-hidden bg-slate-50/60">
        {tab === 'preview' ? <Preview doc={doc} /> : <ExtractedText doc={doc} />}
      </div>
    </article>
  )
}

function DeleteDialog({ doc, onDelete, onClose }: { doc: Doc; onDelete: (doc: Doc) => Promise<void>; onClose: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      await onDelete(doc)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar')
      setLoading(false)
    }
  }

  return (
    <Modal title="¿Eliminar documento?" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Se borrará <span className="font-medium text-slate-900">{doc.filename}</span> (subido por {doc.owner.full_name}) junto con
          su archivo original. Esta acción no se puede deshacer.
        </p>
        <FormError message={error} />
        <ModalActions onCancel={onClose} submitLabel="Eliminar" loading={loading} danger />
      </form>
    </Modal>
  )
}

const STEPS: { status: Status; label: string }[] = [
  { status: 'pending', label: 'En cola' },
  { status: 'processing', label: 'Procesando' },
  { status: 'completed', label: 'Listo' },
]

function Timeline({ status }: { status: Status }) {
  const current = status === 'error' ? 1 : STEPS.findIndex((s) => s.status === status)
  return (
    <ol className="flex items-center gap-2 px-5 pt-4 text-xs font-medium">
      {STEPS.map((step, i) => {
        const done = i < current || status === 'completed'
        const active = i === current && status !== 'completed'
        const failed = status === 'error' && i === current
        const color = failed
          ? 'bg-rose-500 text-white'
          : done
            ? 'bg-emerald-500 text-white'
            : active
              ? 'bg-indigo-600 text-white ring-4 ring-indigo-100'
              : 'bg-slate-200 text-slate-500'
        return (
          <li key={step.status} className="flex flex-1 items-center gap-2 last:flex-none">
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] transition ${color}`}>
              {done ? <Check className="h-3 w-3" strokeWidth={3} /> : failed ? '!' : i + 1}
            </span>
            <span className={failed ? 'text-rose-600' : done || active ? 'text-slate-800' : 'text-slate-400'}>
              {failed ? 'Error' : step.label}
            </span>
            {i < STEPS.length - 1 && <span className={`h-px flex-1 ${done ? 'bg-emerald-300' : 'bg-slate-200'}`} />}
          </li>
        )
      })}
    </ol>
  )
}

function Preview({ doc }: { doc: Doc }) {
  const url = api.fileUrl(doc.id)
  if (doc.content_type === 'application/pdf') {
    // El visor nativo del navegador: rápido y sin librerías extra
    return <iframe src={`${url}#toolbar=0&view=FitH`} title={`Vista previa de ${doc.filename}`} className="h-full min-h-80 w-full" />
  }
  return (
    <div className="grid h-full min-h-80 place-items-center overflow-auto p-6">
      <img src={url} alt={doc.filename} loading="lazy" className="max-h-full rounded-lg shadow-sm ring-1 ring-slate-900/5" />
    </div>
  )
}

function ExtractedText({ doc }: { doc: Doc }) {
  const [copied, setCopied] = useState(false)

  if (!doc.raw_text) {
    const processing = doc.status === 'pending' || doc.status === 'processing'
    return (
      <div className="flex h-full min-h-80 flex-col items-center justify-center p-8 text-center">
        <ScanText className="h-8 w-8 text-slate-300" />
        <p className="mt-3 text-sm font-medium text-slate-700">
          {processing ? 'Extrayendo texto…' : doc.content_type === 'application/pdf' ? 'Sin texto' : 'OCR próximamente'}
        </p>
        <p className="mt-1 max-w-xs text-sm text-slate-500">
          {processing
            ? 'Aparecerá aquí automáticamente en cuanto termine.'
            : doc.content_type === 'application/pdf'
              ? 'Este PDF no contiene texto seleccionable.'
              : 'La lectura de imágenes llega en la fase 3.'}
        </p>
      </div>
    )
  }

  async function copy() {
    await navigator.clipboard.writeText(doc.raw_text ?? '')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="relative h-full">
      <button
        onClick={copy}
        className="absolute top-3 right-5 z-10 inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-xs transition hover:bg-slate-50"
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Copiado' : 'Copiar'}
      </button>
      <pre className="h-full min-h-80 overflow-auto p-5 pr-28 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-slate-700">
        {doc.raw_text}
      </pre>
    </div>
  )
}
