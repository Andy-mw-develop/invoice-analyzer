import {
  ArrowLeft,
  Bot,
  Calculator,
  CircleAlert,
  CircleCheck,
  CornerDownLeft,
  FileQuestion,
  RotateCcw,
  ScanText,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, ApiError, stageOf, type Doc, type Engine, type InvoiceFields, type User } from './api'
import { StatusBadge } from './components/StatusBadge'
import type { Notify } from './components/Toasts'
import { formatDateTime, formatDuration, formatMoney } from './lib/format'

type FieldKey = keyof InvoiceFields
type Form = Record<FieldKey, string>

const FIELDS: { key: FieldKey; label: string; kind: 'text' | 'date' | 'money' | 'currency'; wide?: boolean; placeholder?: string }[] = [
  { key: 'vendor_name', label: 'Proveedor', kind: 'text', wide: true, placeholder: 'Razón social del emisor' },
  { key: 'vendor_tax_id', label: 'NIF / CIF / NIT', kind: 'text', placeholder: 'B12345678' },
  { key: 'invoice_number', label: 'Nº de factura', kind: 'text', placeholder: 'F-2026/001' },
  { key: 'invoice_date', label: 'Fecha de emisión', kind: 'date' },
  { key: 'currency', label: 'Moneda', kind: 'currency' },
  { key: 'subtotal', label: 'Base imponible', kind: 'money' },
  { key: 'tax_amount', label: 'Impuestos (IVA)', kind: 'money' },
  { key: 'total', label: 'Total', kind: 'money', wide: true },
]

const CURRENCIES = ['EUR', 'USD', 'COP', 'MXN', 'ARS', 'CLP', 'PEN', 'GBP']

// --- Conversión formulario <-> datos ------------------------------------------------

/** Acepta "1.234,56", "1234.56" o "1234,5" (lo que escriba una persona en español). */
function parseMoney(raw: string): number | null {
  const s = raw.replace(/[^\d.,-]/g, '')
  if (!s) return null
  const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.'
  const n = Number(s.split(decimal === ',' ? '.' : ',').join('').replace(decimal, '.'))
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

const toInput = (v: string | number | null | undefined, kind: string) =>
  v == null ? '' : kind === 'money' ? String(v).replace('.', ',') : String(v)

function toForm(data: Partial<InvoiceFields> | null): Form {
  return Object.fromEntries(FIELDS.map(({ key, kind }) => [key, toInput(data?.[key], kind)])) as Form
}

function fromForm(form: Form): InvoiceFields {
  const out = {} as Record<FieldKey, string | number | null>
  for (const { key, kind } of FIELDS) {
    const v = form[key].trim()
    out[key] = kind === 'money' ? parseMoney(v) : v || null
  }
  return out as unknown as InvoiceFields
}

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()

// --- Página -----------------------------------------------------------------------

interface Props {
  docId: string
  docs: Doc[]
  user: User
  notify: Notify
}

export function ReviewPage({ docId, docs, user, notify }: Props) {
  const doc = docs.find((d) => d.id === docId)
  const queue = useMemo(() => docs.filter((d) => stageOf(d) === 'to_review'), [docs])

  if (!doc) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <FileQuestion className="h-10 w-10 text-slate-300" />
        <p className="mt-4 font-medium">Documento no encontrado</p>
        <p className="mt-1 text-sm text-slate-500">Puede que se haya eliminado o que no tengas acceso.</p>
        <a href="#/" className="btn-secondary mt-6">
          <ArrowLeft className="h-4 w-4" /> Volver a documentos
        </a>
      </main>
    )
  }
  // key: al pasar a otro documento, el formulario empieza de cero
  return <Review key={doc.id} doc={doc} queue={queue} user={user} notify={notify} />
}

function Review({ doc, queue, user, notify }: { doc: Doc; queue: Doc[]; user: User; notify: Notify }) {
  const [form, setForm] = useState<Form>(() => toForm(doc.data))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  // Si el documento termina de procesarse mientras está abierto, cargamos lo extraído
  const loadedFor = useRef(doc.updated_at)
  useEffect(() => {
    if (doc.status === 'completed' && !doc.reviewed_at && loadedFor.current !== doc.updated_at) {
      loadedFor.current = doc.updated_at
      setForm(toForm(doc.data))
    }
  }, [doc])

  const values = fromForm(form)
  const sum = values.subtotal != null && values.tax_amount != null ? Math.round((values.subtotal + values.tax_amount) * 100) / 100 : null
  const totalsOk = sum == null || values.total == null ? null : Math.abs(sum - values.total) <= Math.max(0.02, Math.abs(values.total) * 0.005)

  const nextInQueue = queue.find((d) => d.id !== doc.id)
  const position = queue.findIndex((d) => d.id === doc.id)
  const ready = doc.status === 'completed'

  async function save(goNext: boolean) {
    setSaving(true)
    setError(null)
    try {
      await api.review(doc.id, values)
      notify({ kind: 'success', title: 'Factura confirmada', text: values.vendor_name ?? doc.filename })
      location.hash = goNext && nextInQueue ? `#/revisar/${nextInQueue.id}` : '#/'
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  async function reprocess() {
    try {
      await api.reprocess(doc.id)
      notify({ kind: 'success', title: 'Procesando de nuevo', text: doc.filename })
    } catch (err) {
      notify({ kind: 'error', title: 'No se pudo reprocesar', text: err instanceof ApiError ? err.message : undefined })
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    save(true)
  }

  // Ctrl/⌘ + Enter: confirmar y pasar a la siguiente
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      formRef.current?.requestSubmit()
    }
  }

  const set = (key: FieldKey, value: string) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <main className="mx-auto max-w-[96rem] px-4 py-6 sm:px-6 lg:px-8">
      {/* Barra superior */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <a href="#/" className="btn-secondary px-3" aria-label="Volver a documentos">
          <ArrowLeft className="h-4 w-4" />
        </a>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold tracking-tight">{doc.filename}</h1>
            <StatusBadge doc={doc} />
          </div>
          <p className="text-xs text-slate-500">
            {user.role === 'admin' && <>Subido por {doc.owner.full_name} · </>}
            {formatDateTime(doc.created_at)}
            {doc.reviewed_at && doc.reviewed_by && (
              <> · Revisado por {doc.reviewed_by.full_name} el {formatDateTime(doc.reviewed_at)}</>
            )}
          </p>
        </div>
        {queue.length > 0 && (
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            {position >= 0 ? `${position + 1} de ${queue.length} por revisar` : `${queue.length} por revisar`}
          </span>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Original */}
        <section className="overflow-hidden rounded-2xl border bg-slate-100 lg:sticky lg:top-24" aria-label="Documento original">
          {doc.content_type === 'application/pdf' ? (
            <iframe src={`${api.fileUrl(doc.id)}#view=FitH`} title={`Original de ${doc.filename}`} className="h-[70vh] w-full lg:h-[calc(100vh-11rem)]" />
          ) : (
            <div className="grid h-[70vh] place-items-center overflow-auto p-4 lg:h-[calc(100vh-11rem)]">
              <img src={api.fileUrl(doc.id)} alt={`Original de ${doc.filename}`} className="max-h-full rounded shadow-sm" />
            </div>
          )}
        </section>

        {/* Formulario */}
        <section className="space-y-4">
          {!ready ? (
            <NotReady doc={doc} onReprocess={reprocess} />
          ) : (
            <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} className="rounded-2xl border bg-white">
              <div className="border-b px-6 py-4">
                <h2 className="font-semibold tracking-tight">Datos de la factura</h2>
                <p className="mt-0.5 text-sm text-slate-500">Comprueba los campos con el original y corrige lo que haga falta.</p>
              </div>

              <div className="grid gap-x-4 gap-y-4 p-6 sm:grid-cols-2">
                {FIELDS.map((field) => (
                  <Field key={field.key} field={field} value={form[field.key]} onChange={(v) => set(field.key, v)} doc={doc} />
                ))}
              </div>

              <TotalsCheck ok={totalsOk} sum={sum} currency={values.currency} onFix={() => sum != null && set('total', toInput(sum, 'money'))} />

              {error && <p className="mx-6 mb-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50/60 px-6 py-4">
                <p className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
                  <kbd className="rounded border bg-white px-1.5 py-0.5 font-sans">Ctrl</kbd>+
                  <kbd className="rounded border bg-white px-1.5 py-0.5 font-sans">
                    <CornerDownLeft className="inline h-3 w-3" />
                  </kbd>
                  confirmar y seguir
                </p>
                <div className="flex gap-2">
                  {nextInQueue && (
                    <button type="button" disabled={saving} onClick={() => save(false)} className="btn-secondary">
                      Confirmar
                    </button>
                  )}
                  <button type="submit" disabled={saving} className="btn-primary">
                    <CircleCheck className="h-4 w-4" />
                    {saving ? 'Guardando…' : nextInQueue ? 'Confirmar y siguiente' : 'Confirmar'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {doc.extracted && <EnginesPanel doc={doc} onReprocess={reprocess} />}
        </section>
      </div>
    </main>
  )
}

// --- Piezas -----------------------------------------------------------------------

function Field({
  field,
  value,
  onChange,
  doc,
}: {
  field: (typeof FIELDS)[number]
  value: string
  onChange: (v: string) => void
  doc: Doc
}) {
  const { key, label, kind, wide, placeholder } = field
  const id = `field-${key}`

  // Si los dos motores leyeron cosas distintas, ofrecemos la otra lectura
  const engines = doc.extracted?.engines
  const used = doc.extracted?.engine
  const otherEngine: Engine = used === 'vision' ? 'rules' : 'vision'
  const other = engines?.[otherEngine]?.fields?.[key]
  const showAlt = !doc.reviewed_at && other != null && !same(other, doc.data?.[key])
  const altText = kind === 'money' ? formatMoney(other as number, doc.data?.currency) : String(other)

  const input = 'input-plain' + (kind === 'money' ? ' text-right font-mono tabular-nums' : '')

  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      {kind === 'currency' ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={input}>
          <option value="">—</option>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={kind === 'date' ? 'date' : 'text'}
          inputMode={kind === 'money' ? 'decimal' : undefined}
          value={value}
          placeholder={placeholder ?? (kind === 'money' ? '0,00' : undefined)}
          onChange={(e) => onChange(e.target.value)}
          className={`${input} ${key === 'total' ? 'text-base font-semibold' : ''}`}
        />
      )}
      {showAlt && (
        <button
          type="button"
          onClick={() => onChange(toInput(other, kind))}
          className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-600/15 ring-inset hover:bg-amber-100"
          title="Usar la lectura del otro motor"
        >
          {otherEngine === 'rules' ? <ScanText className="h-3 w-3 shrink-0" /> : <Bot className="h-3 w-3 shrink-0" />}
          <span className="truncate">
            {otherEngine === 'rules' ? 'OCR' : 'IA'} leyó: <b className="font-medium">{altText}</b>
          </span>
        </button>
      )}
    </div>
  )
}

function TotalsCheck({ ok, sum, currency, onFix }: { ok: boolean | null; sum: number | null; currency: string | null; onFix: () => void }) {
  if (ok === null) return null
  return ok ? (
    <p className="mx-6 mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
      <CircleCheck className="h-4 w-4 shrink-0" /> Base + impuestos = total. Los importes cuadran.
    </p>
  ) : (
    <div className="mx-6 mb-5 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
      <CircleAlert className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        Base + impuestos suman <b>{formatMoney(sum, currency)}</b>, no coincide con el total.
      </span>
      <button type="button" onClick={onFix} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium ring-1 ring-amber-600/20 hover:bg-amber-100">
        <Calculator className="h-3.5 w-3.5" /> Usar la suma
      </button>
    </div>
  )
}

function NotReady({ doc, onReprocess }: { doc: Doc; onReprocess: () => void }) {
  const stage = stageOf(doc)
  return (
    <div className="flex flex-col items-center rounded-2xl border bg-white px-6 py-16 text-center">
      {stage === 'error' ? <CircleAlert className="h-9 w-9 text-rose-400" /> : <Sparkles className="h-9 w-9 animate-pulse text-indigo-400" />}
      <p className="mt-4 font-medium">{stage === 'error' ? 'No se pudo procesar' : 'Leyendo la factura…'}</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">
        {stage === 'error' ? doc.error_message : 'Los campos aparecerán aquí automáticamente en cuanto termine.'}
      </p>
      {stage === 'error' && (
        <button onClick={onReprocess} className="btn-secondary mt-5">
          <RotateCcw className="h-4 w-4" /> Reintentar
        </button>
      )}
    </div>
  )
}

function EnginesPanel({ doc, onReprocess }: { doc: Doc; onReprocess: () => void }) {
  const report = doc.extracted!
  const { rules, vision } = report.engines
  const busy = doc.status === 'pending' || doc.status === 'processing'

  return (
    <details className="group rounded-2xl border bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-6 py-4 text-sm">
        <span className="flex items-center gap-2 font-medium">
          {report.engine === 'vision' ? <Bot className="h-4 w-4 text-violet-500" /> : <ScanText className="h-4 w-4 text-sky-500" />}
          Leído con {report.engine === 'vision' ? `IA (${vision?.model})` : 'OCR + reglas'}
        </span>
        <span className="text-xs text-slate-500 group-open:hidden">Ver detalles</span>
      </summary>
      <div className="space-y-3 border-t px-6 py-4 text-sm">
        <EngineRow
          Icon={ScanText}
          name="OCR + reglas"
          detail={rules?.text_method === 'ocr' ? 'Texto leído con Tesseract' : 'Texto nativo del PDF'}
          ms={rules?.ms}
        />
        <EngineRow
          Icon={Bot}
          name={vision?.model ? `IA local (${vision.model})` : 'IA local'}
          detail={vision ? (vision.error ?? 'Lectura visual del documento') : 'Desactivada: configura VISION_MODEL'}
          ms={vision?.ms}
          failed={!vision || !!vision.error}
        />
        <button onClick={onReprocess} disabled={busy} className="btn-secondary w-full">
          <RotateCcw className="h-4 w-4" /> Volver a procesar
        </button>
        {doc.reviewed_at && <p className="text-xs text-slate-500">Al reprocesar se descarta la revisión actual.</p>}
      </div>
    </details>
  )
}

function EngineRow({ Icon, name, detail, ms, failed }: { Icon: typeof Bot; name: string; detail: string; ms?: number; failed?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${failed ? 'bg-slate-100 text-slate-400' : 'bg-indigo-50 text-indigo-600'}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{name}</p>
        <p className={`text-xs ${failed ? 'text-slate-400' : 'text-slate-500'}`}>{detail}</p>
      </div>
      {ms != null && <span className="text-xs text-slate-500 tabular-nums">{formatDuration(ms)}</span>}
    </div>
  )
}
