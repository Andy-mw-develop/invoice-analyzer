import { lazy, Suspense, useEffect, useState } from 'react'
import { api, type User } from './api'
import { ChangePasswordModal } from './components/ChangePasswordModal'
import { Header, type Page } from './components/Header'
import { Toasts, useToasts } from './components/Toasts'
import { DocumentsPage } from './DocumentsPage'
import { useDocumentStream } from './useDocumentStream'

// Pantallas que no hacen falta al entrar: se descargan la primera vez que se abren
const ReviewPage = lazy(() => import('./ReviewPage').then((m) => ({ default: m.ReviewPage })))
const UsersPage = lazy(() => import('./UsersPage').then((m) => ({ default: m.UsersPage })))

type Route = { page: 'documents' } | { page: 'users' } | { page: 'review'; id: string }

/** Navegación por hash (#/usuarios, #/revisar/<id>): sin librería de rutas ni configurar el servidor. */
function routeFromHash(isAdmin: boolean): Route {
  const review = location.hash.match(/^#\/revisar\/([\w-]+)$/)
  if (review) return { page: 'review', id: review[1] }
  if (isAdmin && location.hash === '#/usuarios') return { page: 'users' }
  return { page: 'documents' }
}

export function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const isAdmin = user.role === 'admin'
  const [route, setRoute] = useState<Route>(() => routeFromHash(isAdmin))
  const [changingPassword, setChangingPassword] = useState(false)
  const { toasts, push, dismiss } = useToasts()

  // El stream vive aquí (no en la página) para no reconectar al cambiar de pantalla
  const { docs, connection } = useDocumentStream(onLogout)

  useEffect(() => {
    const sync = () => {
      setRoute(routeFromHash(isAdmin))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [isAdmin])

  async function logout() {
    await api.logout().catch(() => {})
    onLogout()
  }

  const navPage: Page = route.page === 'users' ? 'users' : 'documents'

  return (
    <div className="min-h-screen">
      <Header
        user={user}
        page={navPage}
        connection={connection}
        onLogout={logout}
        onChangePassword={() => setChangingPassword(true)}
      />

      <Suspense fallback={<div className="min-h-[60vh]" />}>
        {route.page === 'users' && <UsersPage currentUser={user} notify={push} />}
        {route.page === 'review' && <ReviewPage docId={route.id} docs={docs} user={user} notify={push} />}
      </Suspense>
      {route.page === 'documents' && (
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
