import { CloudUpload } from 'lucide-react'
import { useRef, useState } from 'react'

export interface Upload {
  key: string
  name: string
  progress: number
}

export function UploadZone({ uploads, onFiles }: { uploads: Upload[]; onFiles: (files: File[]) => void }) {
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const depth = useRef(0) // dragenter/leave se disparan también en los hijos

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        aria-label="Subir facturas"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
        onDragEnter={(e) => {
          e.preventDefault()
          depth.current++
          setDragging(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          if (--depth.current === 0) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          depth.current = 0
          setDragging(false)
          onFiles(Array.from(e.dataTransfer.files))
        }}
        className={`group relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
          dragging ? 'scale-[1.01] border-indigo-500 bg-indigo-50/70' : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/30'
        }`}
      >
        <span
          className={`grid h-12 w-12 place-items-center rounded-2xl transition ${
            dragging ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100'
          }`}
        >
          <CloudUpload className="h-6 w-6" />
        </span>
        <div>
          <p className="text-sm font-medium">
            {dragging ? 'Suelta para subir' : <><span className="text-indigo-600">Haz clic para subir</span> o arrastra aquí</>}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">PDF, JPG o PNG · hasta 15 MB · varios a la vez</p>
        </div>
        <input
          ref={input}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => {
            onFiles(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
      </div>

      {uploads.map((u) => (
        <div key={u.key} className="animate-fade-in rounded-xl border bg-white px-4 py-3">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate font-medium">{u.name}</span>
            <span className="shrink-0 text-xs text-slate-500 tabular-nums">{Math.round(u.progress * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-indigo-500 transition-[width] duration-150" style={{ width: `${u.progress * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}
