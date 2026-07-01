'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useOnlineStatus } from '@/hooks/use-online-status'
import { getNetworkState } from '@/lib/network'
import { processSyncQueue } from '@/lib/sync'
import { Server, WifiOff, RefreshCw, Trash2 } from 'lucide-react'

export function ConnectionNotifier() {
  const { mode, pendingCount, syncStatus, syncProgress, syncNow, checkConnection, clearPending } = useOnlineStatus()
  const initialSyncDone = useRef(false)

  // Al montar la app, intentar sincronizar inmediatamente si estamos conectados al servidor local.
  useEffect(() => {
    if (!initialSyncDone.current && getNetworkState().mode === 'local') {
      initialSyncDone.current = true
      processSyncQueue().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (syncStatus === 'syncing') {
      toast.loading(
        <span className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" />
          Sincronizando {syncProgress ? `${syncProgress.done}/${syncProgress.total}` : '...'}
        </span>,
        { id: 'connection-status', duration: Infinity }
      )
      return
    }

    if (mode === 'offline') {
      toast.warning(
        <span className="flex items-center gap-2">
          <WifiOff className="h-4 w-4" />
          Sin conexión — Modo offline
        </span>,
        {
          id: 'connection-status',
          duration: Infinity,
          action: {
            label: 'Reintentar',
            onClick: () => checkConnection(),
          },
        }
      )
      return
    }

    if (mode === 'local' && pendingCount > 0) {
      toast.info(
        <span className="flex items-center gap-2">
          <Server className="h-4 w-4" />
          Conectado al servidor local · {pendingCount} pendiente{pendingCount !== 1 ? 's' : ''}
        </span>,
        {
          id: 'connection-status',
          duration: Infinity,
          action: {
            label: 'Sincronizar',
            onClick: () => syncNow(),
          },
          cancel: {
            label: 'Limpiar',
            onClick: () => clearPending(),
          },
        }
      )
      return
    }

    if (mode === 'local' && pendingCount === 0) {
      toast.success(
        <span className="flex items-center gap-2">
          <Server className="h-4 w-4" />
          Conectado al servidor local
        </span>,
        { id: 'connection-status', duration: 3000 }
      )
    }
  }, [mode, pendingCount, syncStatus, syncProgress, syncNow, checkConnection, clearPending])

  return null
}
