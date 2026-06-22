'use client'

import { useEffect } from 'react'
import { cleanupStaleCache } from '@/lib/db'

export function ServiceWorkerRegister() {
  useEffect(() => {
    // Solo registrar SW en producción; en dev puede interferir con HMR/Turbopack
    if (process.env.NODE_ENV === 'development') return

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          console.log('[SW] Registrado:', reg.scope)
        })
        .catch((err) => {
          console.error('[SW] Error:', err)
        })
    }

    cleanupStaleCache().catch(() => {})
  }, [])

  return null
}
