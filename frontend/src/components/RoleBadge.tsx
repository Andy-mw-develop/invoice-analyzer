import { ShieldCheck, User as UserIcon } from 'lucide-react'
import type { Role } from '../api'

export function RoleBadge({ role }: { role: Role }) {
  const admin = role === 'admin'
  const Icon = admin ? ShieldCheck : UserIcon
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        admin ? 'bg-violet-50 text-violet-700 ring-violet-600/20' : 'bg-slate-50 text-slate-600 ring-slate-500/15'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {admin ? 'Administrador' : 'Empleado'}
    </span>
  )
}
