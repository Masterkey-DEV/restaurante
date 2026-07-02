'use client'

import { useEffect } from 'react'
import { cleanupStaleCache } from '@/lib/db'

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

    // Service workers do not work under Tauri's custom URL scheme (tauri://).
    const isTauri = Boolean(
      (window as any).__TAURI__ || (window as any).__TAURI_INTERNALS__
    )
    if (isTauri) return

    // En desarrollo desregistramos cualquier SW activo y limpiamos caches para
    // evitar que sirva contenido cacheado que rompa HMR/Turbopack.
    if (process.env.NODE_ENV === 'development') {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          reg.unregister().catch(() => {})
        }
      }).catch(() => {})

      if ('caches' in window) {
        caches.keys().then((keys) => {
          return Promise.all(keys.map((k) => caches.delete(k).catch(() => false)))
        }).catch(() => {})
      }
      return
    }

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        console.log('[SW] Registrado:', reg.scope)
      })
      .catch((err) => {
        console.error('[SW] Error:', err)
      })

    cleanupStaleCache().catch(() => {})
  }, [])

  return null
}
