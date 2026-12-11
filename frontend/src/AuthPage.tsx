import { ArrowRight, Eye, EyeOff, FileSearch, LoaderCircle, Lock, Mail, ShieldCheck, Zap } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { api, ApiError, type User } from './api'
import { FormError } from './components/Modal'
import { Logo } from './components/Logo'

const FEATURES = [
  { Icon: Zap, title: 'Procesamiento en segundo plano', text: 'Sube decenas de archivos sin esperar: cada uno se procesa en una cola.' },
  { Icon: FileSearch, title: 'Extracción automática', text: 'Lee PDFs y fotos con OCR e IA local, y lo deja listo para revisar.' },
  { Icon: ShieldCheck, title: 'Acceso controlado', text: 'Cada empleado ve solo sus documentos; la administración, todos.' },
]

export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      onAuthenticated(await api.login(email, password))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor')
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Panel de marca */}
      <aside className="relative hidden overflow-hidden bg-indigo-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_-10%_-10%,rgb(99_102_241/0.55),transparent_60%),radial-gradient(40rem_30rem_at_110%_110%,rgb(14_165_233/0.35),transparent_60%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]"
        />

        <div className="relative">
          <Logo inverted />
        </div>

        <div className="relative max-w-md space-y-10">
          <div className="space-y-4">
            <h2 className="text-4xl leading-tight font-semibold tracking-tight text-balance">
              Las facturas del negocio, leídas y ordenadas solas.
            </h2>
            <p className="text-lg text-indigo-200">Sube PDFs o fotos y sigue su procesamiento en tiempo real.</p>
          </div>

          <ul className="space-y-5">
            {FEATURES.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <Icon className="h-5 w-5 text-indigo-200" />
                </span>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-indigo-200/80">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-sm text-indigo-300/70">FastAPI · Celery · Redis · PostgreSQL · Ollama · React</p>
      </aside>

      {/* Formulario */}
      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-slide-up">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">Inicia sesión</h1>
          <p className="mt-1.5 text-sm text-slate-500">Accede con la cuenta que te dio la administración.</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <Field label="Email" Icon={Mail}>
              <input
                type="email"
                required
                autoFocus
                autoComplete="email"
                placeholder="tu@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
              />
            </Field>

            <Field label="Contraseña" Icon={Lock}>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </Field>

            <FormError message={error} />

            <button type="submit" disabled={loading} className="group btn-primary w-full py-2.5 text-base">
              {loading ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Entrar
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          <p className="mt-8 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            ¿No tienes cuenta o olvidaste tu contraseña? Pídesela a la persona que administra la aplicación.
          </p>
        </div>
      </main>
    </div>
  )
}

function Field({ label, Icon, children }: { label: string; Icon: typeof Mail; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <span className="relative block">
        <Icon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
        {children}
      </span>
    </label>
  )
}
