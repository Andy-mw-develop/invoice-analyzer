import { useEffect, useState } from 'react'
import { api, type User } from './api'
import { ChangePasswordModal } from './components/ChangePasswordModal'
import { Header, type Page } from './components/Header'
import { Toasts, useToasts } from './components/Toasts'
import { DocumentsPage } from './DocumentsPage'
import { UsersPage } from './UsersPage'
import { useDocumentStream } from './useDocumentStream'

/** Navegación por hash (#/usuarios): sin librería de rutas y sin configurar el servidor. */
function pageFromHash(isAdmin: boolean): Page {
  return isAdmin && location.hash === '#/usuarios' ? 'users' : 'documents'
}

export function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const isAdmin = user.role === 'admin'
  const [page, setPage] = useState<Page>(() => pageFromHash(isAdmin))
  const [changingPassword, setChangingPassword] = useState(false)
  const { toasts, push, dismiss } = useToasts()

  // El stream vive aquí (no en la página) para no reconectar al cambiar de pestaña
  const { docs, connection } = useDocumentStream(onLogout)

  useEffect(() => {
    const sync = () => setPage(pageFromHash(isAdmin))
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [isAdmin])

  async function logout() {
    await api.logout().catch(() => {})
    onLogout()
  }

  return (
    <div className="min-h-screen">
      <Header
        user={user}
        page={page}
        connection={connection}
        onLogout={logout}
        onChangePassword={() => setChangingPassword(true)}
      />

      {page === 'users' ? (
        <UsersPage currentUser={user} notify={push} />
      ) : (
        <DocumentsPage user={user} docs={docs} connection={connection} notify={push} onUnauthorized={onLogout} />
      )}

      {changingPassword && (
        <ChangePasswordModal
          onClose={() => setChangingPassword(false)}
          onDone={() => {
            setChangingPassword(false)
            push({ kind: 'success', title: 'Contraseña actualizada' })
          }}
        />
      )}

      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  )
}
