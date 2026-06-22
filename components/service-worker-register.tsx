'use client'

import { useEffect } from 'react'
import { cleanupStaleCache } from '@/lib/db'

export function ServiceWorkerRegister() {
  useEffect(() => {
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
