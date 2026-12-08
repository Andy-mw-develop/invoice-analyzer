const sizeFormat = new Intl.NumberFormat('es', { maximumFractionDigits: 1 })

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}

const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 4.35],
  ['month', 12],
  ['year', Infinity],
]

export function formatRelative(iso: string, now = Date.now()): string {
  let value = (new Date(iso).getTime() - now) / 1000
  if (Math.abs(value) < 10) return 'ahora mismo'
  for (const [unit, size] of STEPS) {
    if (Math.abs(value) < size) return relative.format(Math.round(value), unit)
    value /= size
  }
  return ''
}

export function formatMoney(value: number | null | undefined, currency?: string | null): string {
  if (value == null) return '—'
  try {
    return new Intl.NumberFormat('es', currency ? { style: 'currency', currency } : { minimumFractionDigits: 2 }).format(value)
  } catch {
    return new Intl.NumberFormat('es', { minimumFractionDigits: 2 }).format(value) // código de moneda desconocido
  }
}

const dateOnly = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' })

export function formatDate(isoDate: string | null | undefined): string {
  return isoDate ? dateOnly.format(new Date(`${isoDate}T00:00:00Z`)) : '—'
}

export function formatDuration(ms: number | undefined): string {
  if (ms == null) return ''
  return ms < 1000 ? `${ms} ms` : `${new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(ms / 1000)} s`
}

const dateTime = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}
