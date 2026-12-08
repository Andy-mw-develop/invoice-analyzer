import { useEffect, useState } from 'react'
import type { Doc } from './api'

export type Connection = 'connecting' | 'live' | 'reconnecting'

/**
 * Mantiene la lista de documentos sincronizada vía Server-Sent Events.
 * El servidor envía un `snapshot` con la lista completa al conectar (y al reconectar,
 * así no se pierde nada) y luego un evento `document` por cada cambio de estado.
 */
export function useDocumentStream(onUnauthorized: () => void) {
  const [docs, setDocs] = useState<Doc[]>([])
  const [connection, setConnection] = useState<Connection>('connecting')

  useEffect(() => {
    const source = new EventSource('/api/documents/events')

    source.addEventListener('snapshot', (e) => {
      setDocs(JSON.parse((e as MessageEvent).data))
      setConnection('live')
    })

    source.addEventListener('document', (e) => {
      const doc: Doc = JSON.parse((e as MessageEvent).data)
      setDocs((prev) => {
        const i = prev.findIndex((d) => d.id === doc.id)
        if (i === -1) return [doc, ...prev]
        const next = [...prev]
        next[i] = doc
        return next
      })
    })

    source.addEventListener('deleted', (e) => {
      const { id } = JSON.parse((e as MessageEvent).data)
      setDocs((prev) => prev.filter((d) => d.id !== id))
    })

    source.onerror = async () => {
      setConnection('reconnecting')
      // EventSource reintenta solo, pero no expone el código HTTP:
      // si la sesión caducó, dejamos de reintentar y volvemos al login.
      const res = await fetch('/api/auth/me').catch(() => null)
      if (res?.status === 401) {
        source.close()
        onUnauthorized()
      }
    }

    return () => source.close()
  }, [onUnauthorized])

  return { docs, connection }
}
