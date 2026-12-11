import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type Doc, type User } from './api'
import { DocumentDetail } from './components/DocumentDetail'
import { DocumentList } from './components/DocumentList'
import { StatsRow } from './components/StatsRow'
import type { Notify } from './components/Toasts'
import { UploadZone, type Upload } from './components/UploadZone'
import type { Connection } from './useDocumentStream'

const PARALLEL_UPLOADS = 3

interface Props {
  user: User
  docs: Doc[]
  connection: Connection
  notify: Notify
  onUnauthorized: () => void
}

export function DocumentsPage({ user, docs, connection, notify, onUnauthorized }: Props) {
  const isAdmin = user.role === 'admin'
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [uploads, setUploads] = useState<Upload[]>([])
  const detailRef = useRef<HTMLDivElement>(null)

  // Refresca los "hace 2 min" sin volver a pedir nada al servidor
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  // Avisa cuando un documento termina mal (el éxito ya se ve en la lista)
  const lastStatus = useRef(new Map<string, string>())
  useEffect(() => {
    for (const d of docs) {
      const prev = lastStatus.current.get(d.id)
      if (prev && prev !== 'error' && d.status === 'error') notify({ kind: 'error', title: 'No se pudo procesar', text: d.filename })
      lastStatus.current.set(d.id, d.status)
    }
  }, [docs, notify])

  async function uploadFiles(files: File[]) {
    if (!files.length) return
    const queue = files.map((file, i) => ({ file, key: `${Date.now()}-${i}-${file.name}` }))
    setUploads((u) => [...u, ...queue.map(({ key, file }) => ({ key, name: file.name, progress: 0 }))])

    let ok = 0
    // Unas pocas subidas en paralelo: rápido sin saturar la conexión
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { file, key } = item
        try {
          const doc = await api.upload(file, (p) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, progress: p } : x))))
          ok++
          if (files.length === 1) setSelectedId(doc.id)
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) return onUnauthorized()
          notify({ kind: 'error', title: `No se pudo subir ${file.name}`, text: err instanceof Error ? err.message : undefined })
        } finally {
          setUploads((u) => u.filter((x) => x.key !== key))
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, files.length) }, worker))
    if (ok) notify({ kind: 'success', title: ok === 1 ? 'Documento subido' : `${ok} documentos subidos`, text: 'Procesándose en segundo plano' })
  }

  async function deleteDocument(doc: Doc) {
    await api.deleteDocument(doc.id) // el evento SSE `deleted` lo quita de la lista
    setSelectedId(null)
    notify({ kind: 'success', title: 'Documento eliminado', text: doc.filename })
  }

  function select(id: string) {
    setSelectedId(id)
    // En móvil el detalle está debajo de la lista: lo traemos a la vista
    if (window.matchMedia('(max-width: 1023px)').matches) {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{isAdmin ? 'Documentos del negocio' : 'Mis documentos'}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAdmin
            ? 'Todos los documentos subidos por el equipo, actualizados en tiempo real.'
            : 'Sube tus facturas y sigue su procesamiento en tiempo real.'}
        </p>
      </div>

      <StatsRow docs={docs} loading={connection === 'connecting'} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="space-y-4" aria-label="Lista de documentos">
          <UploadZone uploads={uploads} onFiles={uploadFiles} />
          <DocumentList
            docs={docs}
            loading={connection === 'connecting'}
            selectedId={selectedId}
            onSelect={select}
            now={now}
            showOwner={isAdmin}
          />
        </section>

        <section ref={detailRef} className="scroll-mt-20 lg:sticky lg:top-24" aria-label="Detalle del documento">
          <DocumentDetail
            doc={docs.find((d) => d.id === selectedId)}
            showOwner={isAdmin}
            onDelete={isAdmin ? deleteDocument : undefined}
          />
        </section>
      </div>
    </main>
  )
}
