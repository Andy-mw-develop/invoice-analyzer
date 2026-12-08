import { ChevronDown, FileText, KeyRound, LogOut, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { User } from '../api'
import type { Connection } from '../useDocumentStream'
import { Logo } from './Logo'
import { RoleBadge } from './RoleBadge'

export type Page = 'documents' | 'users'

const CONNECTION: Record<Connection, { label: string; dot: string; ring: string }> = {
  connecting: { label: 'Conectando', dot: 'bg-slate-400', ring: 'text-slate-600 bg-slate-100' },
  live: { label: 'En vivo', dot: 'bg-emerald-500', ring: 'text-emerald-700 bg-emerald-50' },
  reconnecting: { label: 'Reconectando', dot: 'bg-amber-500', ring: 'text-amber-700 bg-amber-50' },
}

const NAV: { page: Page; label: string; Icon: typeof FileText; adminOnly?: boolean }[] = [
  { page: 'documents', label: 'Documentos', Icon: FileText },
  { page: 'users', label: 'Usuarios', Icon: Users, adminOnly: true },
]

interface Props {
  user: User
  page: Page
  connection: Connection
  onLogout: () => void
  onChangePassword: () => void
}

export function Header({ user, page, connection, onLogout, onChangePassword }: Props) {
  const conn = CONNECTION[connection]
  const nav = NAV.filter((n) => !n.adminOnly || user.role === 'admin')

  return (
    <header className="sticky top-0 z-30 border-b bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <div className="hidden sm:block">
            <Logo />
          </div>
          {nav.length > 1 && (
            <nav className="flex gap-1">
              {nav.map(({ page: p, label, Icon }) => (
                <a
                  key={p}
                  href={`#/${p === 'users' ? 'usuarios' : ''}`}
                  aria-current={page === p ? 'page' : undefined}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    page === p ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </a>
              ))}
            </nav>
          )}
          {nav.length === 1 && (
            <div className="sm:hidden">
              <Logo />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span
            title="Estado de la conexión en tiempo real"
            className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${conn.ring}`}
          >
            <span className="relative flex h-2 w-2">
              {connection === 'live' && <span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${conn.dot}`} />}
              <span className={`relative h-2 w-2 rounded-full ${conn.dot}`} />
            </span>
            <span className="hidden md:inline">{conn.label}</span>
          </span>
          <UserMenu user={user} onLogout={onLogout} onChangePassword={onChangePassword} />
        </div>
      </div>
    </header>
  )
}

function UserMenu({ user, onLogout, onChangePassword }: Pick<Props, 'user' | 'onLogout' | 'onChangePassword'>) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100'

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2.5 rounded-full py-1 pr-2 pl-1 transition hover:bg-slate-100"
      >
        <Avatar name={user.full_name} />
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-sm font-medium">{user.full_name}</span>
          <span className="block text-xs text-slate-500">{user.role === 'admin' ? 'Administrador' : 'Empleado'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-64 animate-slide-up rounded-xl border bg-white p-1.5 shadow-lg shadow-slate-900/10">
          <div className="space-y-1.5 px-3 py-2.5">
            <p className="truncate text-sm font-medium">{user.full_name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <RoleBadge role={user.role} />
          </div>
          <div className="my-1 border-t" />
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onChangePassword()
            }}
            className={item}
          >
            <KeyRound className="h-4 w-4 text-slate-400" />
            Cambiar contraseña
          </button>
          <button role="menuitem" onClick={onLogout} className={item}>
            <LogOut className="h-4 w-4 text-slate-400" />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  )
}

const AVATAR_COLORS = ['from-indigo-500 to-violet-500', 'from-sky-500 to-cyan-500', 'from-emerald-500 to-teal-500', 'from-amber-500 to-orange-500', 'from-rose-500 to-pink-500']

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
  // Color estable por nombre
  const color = AVATAR_COLORS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white uppercase ${color} ${
        size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs'
      }`}
    >
      {initials || '?'}
    </span>
  )
}
