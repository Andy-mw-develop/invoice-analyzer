import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'
import { FormError, Modal, ModalActions } from './Modal'

export function ChangePasswordModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next !== repeat) return setError('Las contraseñas nuevas no coinciden')
    setError(null)
    setLoading(true)
    try {
      await api.changePassword(current, next)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña')
      setLoading(false)
    }
  }

  return (
    <Modal title="Cambiar contraseña" description="Usa al menos 8 caracteres." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Contraseña actual</span>
          <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="input-plain" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Nueva contraseña</span>
          <input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="input-plain" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Repite la nueva contraseña</span>
          <input type="password" required minLength={8} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className="input-plain" />
        </label>
        <FormError message={error} />
        <ModalActions onCancel={onClose} submitLabel="Guardar" loading={loading} />
      </form>
    </Modal>
  )
}
