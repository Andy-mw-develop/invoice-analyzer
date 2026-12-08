import { Check, Copy, KeyRound, Pencil, Power, RefreshCw, ShieldCheck, User as UserIcon, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiError, type NewUser, type Role, type User } from './api'
import { Avatar } from './components/Header'
import { FormError, Modal, ModalActions } from './components/Modal'
import { RoleBadge } from './components/RoleBadge'
import type { Notify } from './components/Toasts'
import { formatDateTime } from './lib/format'

type Dialog = { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'password'; user: User } | null

export function UsersPage({ currentUser, notify }: { currentUser: User; notify: Notify }) {
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)

  const load = useCallback(() => {
    api.users().then(setUsers, (err) => setError(err instanceof ApiError ? err.message : 'No se pudieron cargar los usuarios'))
  }, [])
  useEffect(load, [load])

  const replace = (u: User) => setUsers((list) => list?.map((x) => (x.id === u.id ? u : x)) ?? null)

  async function toggleActive(user: User) {
    try {
      const updated = await api.updateUser(user.id, { is_active: !user.is_active })
      replace(updated)
      notify({ kind: 'success', title: updated.is_active ? 'Usuario activado' : 'Usuario desactivado', text: updated.full_name })
    } catch (err) {
      notify({ kind: 'error', title: 'No se pudo cambiar el estado', text: err instanceof ApiError ? err.message : undefined })
    }
  }

  const counts = useMemo(() => {
    const list = users ?? []
    return {
      admins: list.filter((u) => u.role === 'admin' && u.is_active).length,
      employees: list.filter((u) => u.role === 'employee' && u.is_active).length,
      inactive: list.filter((u) => !u.is_active).length,
    }
  }, [users])

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="mt-1 text-sm text-slate-500">
            {users
              ? `${counts.admins} ${counts.admins === 1 ? 'administrador' : 'administradores'} · ${counts.employees} ${counts.employees === 1 ? 'empleado' : 'empleados'}${counts.inactive ? ` · ${counts.inactive} desactivados` : ''}`
              : 'Gestiona quién puede acceder a la aplicación.'}
          </p>
        </div>
        <button onClick={() => setDialog({ kind: 'create' })} className="btn-primary">
          <UserPlus className="h-4 w-4" />
          Nuevo usuario
        </button>
      </div>

      <FormError message={error} />

      <div className="overflow-hidden rounded-2xl border bg-white">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50/80 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
            <tr>
              <th className="px-5 py-3 font-medium">Usuario</th>
              <th className="px-5 py-3 font-medium">Rol</th>
              <th className="hidden px-5 py-3 font-medium md:table-cell">Estado</th>
              <th className="hidden px-5 py-3 font-medium lg:table-cell">Alta</th>
              <th className="px-5 py-3">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users === null
              ? [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-5 py-4">
                      <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              : users.map((u) => {
                  const isMe = u.id === currentUser.id
                  return (
                    <tr key={u.id} className={`transition hover:bg-slate-50/60 ${u.is_active ? '' : 'opacity-60'}`}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.full_name} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {u.full_name} {isMe && <span className="font-normal text-slate-400">(tú)</span>}
                            </p>
                            <p className="truncate text-xs text-slate-500">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <RoleBadge role={u.role} />
                      </td>
                      <td className="hidden px-5 py-3.5 md:table-cell">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span className={`h-1.5 w-1.5 rounded-full ${u.is_active ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          {u.is_active ? 'Activo' : 'Desactivado'}
                        </span>
                      </td>
                      <td className="hidden px-5 py-3.5 text-xs text-slate-500 lg:table-cell">{formatDateTime(u.created_at)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                          <IconButton label="Editar" Icon={Pencil} onClick={() => setDialog({ kind: 'edit', user: u })} />
                          <IconButton label="Restablecer contraseña" Icon={KeyRound} onClick={() => setDialog({ kind: 'password', user: u })} />
                          <IconButton
                            label={isMe ? 'No puedes desactivarte a ti mismo' : u.is_active ? 'Desactivar' : 'Activar'}
                            Icon={Power}
                            onClick={() => toggleActive(u)}
                            disabled={isMe}
                            danger={u.is_active}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
          </tbody>
        </table>
      </div>

      {dialog?.kind === 'create' && (
        <CreateUserDialog
          onClose={() => setDialog(null)}
          onCreated={(u) => {
            setUsers((list) => [...(list ?? []), u])
            setDialog(null)
            notify({ kind: 'success', title: 'Usuario creado', text: `${u.full_name} ya puede iniciar sesión` })
          }}
        />
      )}
      {dialog?.kind === 'edit' && (
        <EditUserDialog
          user={dialog.user}
          isMe={dialog.user.id === currentUser.id}
          onClose={() => setDialog(null)}
          onSaved={(u) => {
            replace(u)
            setDialog(null)
            notify({ kind: 'success', title: 'Cambios guardados', text: u.full_name })
          }}
        />
      )}
      {dialog?.kind === 'password' && (
        <ResetPasswordDialog
          user={dialog.user}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null)
            notify({ kind: 'success', title: 'Contraseña restablecida', text: dialog.user.full_name })
          }}
        />
      )}
    </main>
  )
}

function IconButton({
  label,
  Icon,
  onClick,
  disabled,
  danger,
}: {
  label: string
  Icon: typeof Pencil
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition disabled:cursor-not-allowed disabled:opacity-30 ${
        danger ? 'hover:bg-rose-50 hover:text-rose-600' : 'hover:bg-slate-100 hover:text-slate-700'
      }`}
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}

// --- Diálogos ----------------------------------------------------------------------

/** Contraseña temporal legible (sin 0/O, 1/l…) para dictarla o copiarla al empleado. */
function generatePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium text-slate-700">Contraseña temporal</span>
      <div className="flex gap-2">
        <input
          required
          minLength={8}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="input-plain font-mono"
        />
        <button type="button" onClick={() => onChange(generatePassword())} title="Generar otra" aria-label="Generar otra contraseña" className="btn-secondary px-3">
          <RefreshCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          title="Copiar"
          aria-label="Copiar contraseña"
          className="btn-secondary px-3"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <p className="text-xs text-slate-500">Cópiala y pásasela a la persona. Podrá cambiarla desde su menú.</p>
    </div>
  )
}

function RolePicker({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  const options: { role: Role; title: string; text: string; Icon: typeof UserIcon }[] = [
    { role: 'employee', title: 'Empleado', text: 'Sube y consulta sus propios documentos.', Icon: UserIcon },
    { role: 'admin', title: 'Administrador', text: 'Ve todos los documentos y gestiona usuarios.', Icon: ShieldCheck },
  ]
  return (
    <fieldset disabled={disabled} className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium text-slate-700">Rol</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ role, title, text, Icon }) => (
          <label
            key={role}
            className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
              value === role ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500' : 'hover:border-slate-300'
            }`}
          >
            <input type="radio" name="role" value={role} checked={value === role} onChange={() => onChange(role)} className="sr-only" />
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${value === role ? 'text-indigo-600' : 'text-slate-400'}`} />
            <span>
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-xs text-slate-500">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function useSubmit<T>(action: () => Promise<T>, onSuccess: (result: T) => void) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      onSuccess(await action())
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo completar la acción')
      setLoading(false)
    }
  }
  return { submit, loading, error }
}

function CreateUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (u: User) => void }) {
  const [form, setForm] = useState<NewUser>(() => ({ full_name: '', email: '', role: 'employee', password: generatePassword() }))
  const set = <K extends keyof NewUser>(key: K, value: NewUser[K]) => setForm((f) => ({ ...f, [key]: value }))
  const { submit, loading, error } = useSubmit(() => api.createUser(form), onCreated)

  return (
    <Modal title="Nuevo usuario" description="La persona podrá entrar con este email y la contraseña temporal." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Nombre completo</span>
          <input required autoFocus value={form.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="Ana López" className="input-plain" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Email</span>
          <input type="email" required value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="ana@empresa.com" className="input-plain" />
        </label>
        <RolePicker value={form.role} onChange={(r) => set('role', r)} />
        <PasswordField value={form.password} onChange={(p) => set('password', p)} />
        <FormError message={error} />
        <ModalActions onCancel={onClose} submitLabel="Crear usuario" loading={loading} />
      </form>
    </Modal>
  )
}

function EditUserDialog({ user, isMe, onClose, onSaved }: { user: User; isMe: boolean; onClose: () => void; onSaved: (u: User) => void }) {
  const [fullName, setFullName] = useState(user.full_name)
  const [role, setRole] = useState<Role>(user.role)
  const { submit, loading, error } = useSubmit(() => api.updateUser(user.id, { full_name: fullName, role }), onSaved)

  return (
    <Modal title="Editar usuario" description={user.email} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Nombre completo</span>
          <input required autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-plain" />
        </label>
        <RolePicker value={role} onChange={setRole} disabled={isMe} />
        {isMe && <p className="text-xs text-slate-500">No puedes cambiar tu propio rol: pídeselo a otro administrador.</p>}
        <FormError message={error} />
        <ModalActions onCancel={onClose} submitLabel="Guardar" loading={loading} />
      </form>
    </Modal>
  )
}

function ResetPasswordDialog({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState(generatePassword)
  const { submit, loading, error } = useSubmit(() => api.resetPassword(user.id, password), onDone)

  return (
    <Modal title="Restablecer contraseña" description={`Nueva contraseña para ${user.full_name}.`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <PasswordField value={password} onChange={setPassword} />
        <FormError message={error} />
        <ModalActions onCancel={onClose} submitLabel="Restablecer" loading={loading} />
      </form>
    </Modal>
  )
}
