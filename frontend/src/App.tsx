import { useCallback, useEffect, useState } from 'react'

type Status = 'pending' | 'processing' | 'completed' | 'error'

interface Doc {
  id: string
  filename: string
  content_type: string
  size_bytes: number
  status: Status
  error_message: string | null
  raw_text: string | null
  created_at: string
}

const STATUS_STYLE: Record<Status, string> = {
  pending: 'bg-slate-100 text-slate-700',
  processing: 'bg-amber-100 text-amber-800 animate-pulse',
  completed: 'bg-emerald-100 text-emerald-800',
  error: 'bg-rose-100 text-rose-800',
}

const STATUS_LABEL: Record<Status, string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  completed: 'Completado',
  error: 'Error',
}

export default function App() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [selected, setSelected] = useState<Doc | null>(null)
  const [dragging, setDragging] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch('/api/documents')
    if (res.ok) setDocs(await res.json())
  }, [])

  // Fase 1: polling cada 2 s mientras haya trabajos en curso. Fase 2: SSE.
  const busy = docs.some((d) => d.status === 'pending' || d.status === 'processing')
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (!busy) return
    const t = setInterval(load, 2000)
    return () => clearInterval(t)
  }, [busy, load])

  async function upload(files: FileList | null) {
    if (!files) return
    setUploadError(null)
    for (const file of Array.from(files)) {
      const body = new FormData()
      body.append('file', file)
      const res = await fetch('/api/documents', { method: 'POST', body })
      if (!res.ok) {
        const { detail } = await res.json().catch(() => ({ detail: res.statusText }))
        setUploadError(`${file.name}: ${detail}`)
      }
    }
    load()
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white px-8 py-5">
        <h1 className="text-xl font-semibold">Analizador de facturas</h1>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 p-8 lg:grid-cols-2">
        <section className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              upload(e.dataTransfer.files)
            }}
            className={`flex h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition ${
              dragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-white hover:border-indigo-400'
            }`}
          >
            <span className="font-medium">Arrastra facturas aquí o haz clic</span>
            <span className="text-sm text-slate-500">PDF, JPG o PNG · máx. 15 MB</span>
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => upload(e.target.files)} />
          </label>
          {uploadError && <p className="text-sm text-rose-600">{uploadError}</p>}

          <ul className="divide-y rounded-xl border bg-white">
            {docs.length === 0 && <li className="p-4 text-sm text-slate-500">Aún no hay documentos.</li>}
            {docs.map((d) => (
              <li
                key={d.id}
                onClick={() => setSelected(d)}
                className={`flex cursor-pointer items-center justify-between gap-4 p-4 hover:bg-slate-50 ${
                  selected?.id === d.id ? 'bg-indigo-50' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.filename}</p>
                  <p className="text-xs text-slate-500">
                    {(d.size_bytes / 1024).toFixed(0)} KB · {new Date(d.created_at).toLocaleString()}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLE[d.status]}`}>
                  {STATUS_LABEL[d.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border bg-white p-6">
          {selected ? (
            <DocDetail doc={docs.find((d) => d.id === selected.id) ?? selected} />
          ) : (
            <p className="text-sm text-slate-500">Selecciona un documento para ver el texto extraído.</p>
          )}
        </section>
      </main>
    </div>
  )
}

function DocDetail({ doc }: { doc: Doc }) {
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">{doc.filename}</h2>
      {doc.status === 'error' && <p className="text-sm text-rose-600">{doc.error_message}</p>}
      {doc.status === 'completed' && !doc.raw_text && (
        <p className="text-sm text-slate-500">Imagen guardada. El OCR llega en la fase 3.</p>
      )}
      {doc.raw_text && (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-4 text-xs">{doc.raw_text}</pre>
      )}
    </div>
  )
}
