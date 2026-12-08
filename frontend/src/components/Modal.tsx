import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/** Diálogo nativo (<dialog>): foco atrapado, Escape y capa de fondo gratis, sin librerías. */
export function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    // showModal enfoca el primer elemento (la ✕); preferimos el primer campo del formulario
    dialog.querySelector<HTMLElement>('input:not([type=radio]), textarea, select')?.focus()
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // clic fuera del panel
      className="m-auto w-full max-w-md animate-slide-up rounded-2xl bg-white p-0 shadow-2xl shadow-slate-900/20 backdrop:bg-slate-900/40 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="-m-1 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="animate-fade-in rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/10 ring-inset">
      {message}
    </p>
  )
}

export function ModalActions({
  onCancel,
  submitLabel,
  loading,
  danger = false,
}: {
  onCancel: () => void
  submitLabel: string
  loading: boolean
  danger?: boolean
}) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" onClick={onCancel} className="btn-secondary">
        Cancelar
      </button>
      <button type="submit" disabled={loading} className={danger ? 'btn-danger' : 'btn-primary'}>
        {loading ? 'Un momento…' : submitLabel}
      </button>
    </div>
  )
}
