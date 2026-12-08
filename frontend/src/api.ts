export type Status = 'pending' | 'processing' | 'completed' | 'error'

export interface InvoiceFields {
  vendor_name: string | null
  vendor_tax_id: string | null
  invoice_number: string | null
  invoice_date: string | null // YYYY-MM-DD
  subtotal: number | null
  tax_amount: number | null
  total: number | null
  currency: string | null
}

export type Engine = 'rules' | 'vision'

export interface EngineReport {
  fields?: InvoiceFields
  ms?: number
  model?: string
  text_method?: 'pdf-text' | 'ocr'
  error?: string
}

export interface ExtractionReport {
  engine: Engine
  engines: Partial<Record<Engine, EngineReport>>
  checks: { totals_match: boolean | null }
}

export interface Doc {
  id: string
  owner: { id: string; full_name: string }
  filename: string
  content_type: string
  size_bytes: number
  status: Status
  error_message: string | null
  raw_text: string | null
  extracted: ExtractionReport | null
  data: Partial<InvoiceFields> | null
  reviewed_at: string | null
  reviewed_by: { id: string; full_name: string } | null
  created_at: string
  updated_at: string
}

/** Estado de cara al usuario: el de procesamiento y, al terminar, el de revisión. */
export type Stage = 'pending' | 'processing' | 'error' | 'to_review' | 'reviewed'

export function stageOf(doc: Doc): Stage {
  if (doc.status !== 'completed') return doc.status
  return doc.reviewed_at ? 'reviewed' : 'to_review'
}

export type Role = 'admin' | 'employee'

export interface User {
  id: string
  email: string
  full_name: string
  role: Role
  is_active: boolean
  created_at: string
}

export interface NewUser {
  full_name: string
  email: string
  role: Role
  password: string
}

export type UserChanges = Partial<Pick<User, 'full_name' | 'role' | 'is_active'>>

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function errorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  // Errores de validación de FastAPI: lista de { msg, loc }
  if (Array.isArray(detail) && detail[0]?.msg) {
    const field = detail[0].loc?.at(-1)
    if (field === 'password' || field === 'new_password') return 'La contraseña debe tener al menos 8 caracteres'
    if (field === 'email') return 'Email no válido'
    if (field === 'full_name') return 'El nombre es obligatorio'
    const msg = String(detail[0].msg).replace(/^Value error, /, '')
    return msg.charAt(0).toUpperCase() + msg.slice(1)
  }
  return fallback
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // La cookie httpOnly con el JWT viaja sola (mismo origen gracias al proxy de Vite)
  const res = await fetch(path, { credentials: 'same-origin', ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, errorMessage(body.detail, res.statusText))
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

const json = (body: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  // Sesión
  me: () => request<User>('/api/auth/me'),
  login: (email: string, password: string) => request<User>('/api/auth/login', json({ email, password })),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  changePassword: (current_password: string, new_password: string) =>
    request<void>('/api/auth/password', json({ current_password, new_password })),

  // Documentos
  upload: uploadWithProgress,
  fileUrl: (id: string) => `/api/documents/${id}/file`,
  deleteDocument: (id: string) => request<void>(`/api/documents/${id}`, { method: 'DELETE' }),
  review: (id: string, fields: InvoiceFields) => request<Doc>(`/api/documents/${id}/review`, json(fields, 'PUT')),
  reprocess: (id: string) => request<Doc>(`/api/documents/${id}/reprocess`, { method: 'POST' }),

  // Usuarios (solo administrador)
  users: () => request<User[]>('/api/users'),
  createUser: (user: NewUser) => request<User>('/api/users', json(user)),
  updateUser: (id: string, changes: UserChanges) => request<User>(`/api/users/${id}`, json(changes, 'PATCH')),
  resetPassword: (id: string, password: string) => request<void>(`/api/users/${id}/password`, json({ password }, 'PUT')),
}

/** fetch no informa del progreso de subida; XMLHttpRequest sí. */
function uploadWithProgress(file: File, onProgress: (fraction: number) => void): Promise<Doc> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/documents')
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(xhr.response as Doc)
      reject(new ApiError(xhr.status, errorMessage(xhr.response?.detail, 'Error al subir')))
    }
    xhr.onerror = () => reject(new ApiError(0, 'No se pudo conectar con el servidor'))
    const body = new FormData()
    body.append('file', file)
    xhr.send(body)
  })
}
