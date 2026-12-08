import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useCallback, useState } from 'react'

export interface Toast {
  id: number
  kind: 'success' | 'error'
  title: string
  text?: string
}

export type Notify = (toast: Omit<Toast, 'id'>) => void

let nextId = 1

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const push = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = nextId++
      setToasts((t) => [...t.slice(-3), { ...toast, id }])
      setTimeout(() => dismiss(id), toast.kind === 'error' ? 7000 : 4000)
    },
    [dismiss],
  )

  return { toasts, push, dismiss }
}

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const Icon = t.kind === 'success' ? CircleCheck : CircleAlert
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border bg-white p-4 shadow-lg shadow-slate-900/5"
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${t.kind === 'success' ? 'text-emerald-500' : 'text-rose-500'}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.text && <p className="mt-0.5 truncate text-sm text-slate-500">{t.text}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} aria-label="Cerrar aviso" className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
