'use client'

import { useOnlineStatus } from '@/hooks/use-online-status'
import { Wifi, WifiOff, RefreshCw, Cloud, Server, AlertTriangle, X, List } from 'lucide-react'
import { useEffect, useState } from 'react'

export function OfflineBanner() {
  const { isOnline, mode, pendingCount, syncStatus, syncProgress, syncNow, checkConnection, clearPending } = useOnlineStatus()
  const [visible, setVisible] = useState(false)
  const [checking, setChecking] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [clearing, setClearing] = useState(false)

  useEffect(() => {
    if (pendingCount > 0 || syncStatus === 'syncing') {
      setVisible(true)
    } else {
      const t = setTimeout(() => setVisible(false), 3000)
      return () => clearTimeout(t)
    }
  }, [mode, pendingCount, syncStatus])

  const handleRetry = async () => {
    setChecking(true)
    await checkConnection()
    setChecking(false)
  }

  const handleSyncNow = async () => {
    await syncNow()
  }

  const handleClear = async () => {
    setClearing(true)
    await clearPending()
    setClearing(false)
  }

  if (!visible) return null

  if (syncStatus === 'syncing') {
    return (
      <div className="fixed top-0 left-0 right-0 z-[60] bg-blue-600 text-white px-4 py-2 text-sm flex items-center justify-center gap-2">
        <RefreshCw className="h-4 w-4 animate-spin" />
        <span>
          Sincronizando {syncProgress ? `${syncProgress.done}/${syncProgress.total}` : '...'}
        </span>
      </div>
    )
  }

  if (mode === 'offline') {
    return (
      <div className="fixed top-0 left-0 right-0 z-[60] bg-amber-600 text-white">
        <div className="px-4 py-2 text-sm flex items-center justify-center gap-2 flex-wrap">
          <WifiOff className="h-4 w-4" />
          <span>Sin conexión — Modo offline</span>
          {pendingCount > 0 && (
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="ml-2 bg-amber-700 px-2 py-0.5 rounded-full text-xs hover:bg-amber-800 flex items-center gap-1"
            >
              <List className="h-3 w-3" />
              {pendingCount} pendiente{pendingCount !== 1 ? 's' : ''}
            </button>
          )}
          <button
            onClick={handleRetry}
            disabled={checking}
            className="ml-3 bg-white/20 px-2.5 py-0.5 rounded text-xs font-medium hover:bg-white/30 disabled:opacity-50 flex items-center gap-1"
          >
            <RefreshCw className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Verificando...' : 'Reintentar'}
          </button>
          <button
            onClick={() => setVisible(false)}
            className="ml-1 p-0.5 hover:bg-amber-700 rounded"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {showDetails && pendingCount > 0 && (
          <div className="px-4 py-2 bg-amber-700/50 text-xs border-t border-amber-500">
            <p>Hay {pendingCount} operación{pendingCount !== 1 ? 'es' : ''} pendiente{pendingCount !== 1 ? 's' : ''} de sincronizar.</p>
            <p className="text-amber-200 mt-0.5">Se enviarán automáticamente al recuperar la conexión.</p>
            <p className="text-amber-200">Puede seguir usando el sistema con normalidad (solo efectivo).</p>
          </div>
        )}
      </div>
    )
  }

  if (mode === 'local') {
    return (
      <div className="fixed top-0 left-0 right-0 z-[60] bg-green-700 text-white px-4 py-2 text-sm flex items-center justify-center gap-2">
        <Server className="h-4 w-4" />
        <span>Conectado al servidor local</span>
        {pendingCount > 0 && (
          <span className="ml-2 bg-green-800 px-2 py-0.5 rounded-full text-xs">
            {pendingCount} pendiente{pendingCount !== 1 ? 's' : ''}
          </span>
        )}
        <button
          onClick={() => setVisible(false)}
          className="ml-1 p-0.5 hover:bg-green-800 rounded"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  if (pendingCount > 0 && mode === 'local') {
    return (
      <div className="fixed top-0 left-0 right-0 z-[60] bg-blue-600 text-white px-4 py-2 text-sm flex items-center justify-center gap-2">
        <AlertTriangle className="h-4 w-4" />
        <span>{pendingCount} operación{pendingCount !== 1 ? 'es' : ''} pendiente{pendingCount !== 1 ? 's' : ''}</span>
        <button
          onClick={handleSyncNow}
          className="ml-3 bg-white/20 px-2.5 py-0.5 rounded text-xs font-medium hover:bg-white/30 flex items-center gap-1"
        >
          <RefreshCw className="h-3 w-3" />
          Sincronizar ahora
        </button>
        <button
          onClick={handleClear}
          disabled={clearing}
          className="ml-2 bg-red-600/80 hover:bg-red-700 px-2.5 py-0.5 rounded text-xs font-medium disabled:opacity-50"
        >
          {clearing ? 'Limpiando...' : 'Limpiar'}
        </button>
        <button
          onClick={() => setVisible(false)}
          className="ml-1 p-0.5 hover:bg-blue-700 rounded"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  return null
}
