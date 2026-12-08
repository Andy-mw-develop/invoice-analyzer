import { useCallback, useEffect, useState } from 'react'
import { api, type User } from './api'
import { AuthPage } from './AuthPage'
import { Shell } from './Shell'

type AuthState = { status: 'loading' } | { status: 'anonymous' } | { status: 'authenticated'; user: User }

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })

  // ¿Hay una sesión válida (cookie)? Se comprueba una vez al cargar la app
  useEffect(() => {
    api
      .me()
      .then((user) => setAuth({ status: 'authenticated', user }))
      .catch(() => setAuth({ status: 'anonymous' }))
  }, [])

  // Estable entre renders: useDocumentStream la usa como dependencia del efecto
  const logout = useCallback(() => setAuth({ status: 'anonymous' }), [])

  if (auth.status === 'loading') return <div className="min-h-screen bg-slate-50" />
  if (auth.status === 'anonymous') {
    return <AuthPage onAuthenticated={(user) => setAuth({ status: 'authenticated', user })} />
  }
  // key: si entra otra persona, todo el estado de la sesión anterior se descarta
  return <Shell key={auth.user.id} user={auth.user} onLogout={logout} />
}
