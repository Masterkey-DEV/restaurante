'use client'

import { useState, useEffect, useCallback } from 'react'
import { getNetworkState, onNetworkChange, detectMode, type NetworkState, type ConnectionMode } from '@/lib/network'
import { processSyncQueue, onSyncChange, clearSyncQueue } from '@/lib/sync'

export function useOnlineStatus() {
  const [state, setState] = useState<NetworkState>(getNetworkState())
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error'>('idle')
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null)

  useEffect(() => {
    const unsub = onNetworkChange((newState) => setState({ ...newState }))
    const unsubSync = onSyncChange((status, progress) => {
      setSyncStatus(status)
      setSyncProgress(progress || null)
    })

    detectMode()

    return () => {
      unsub()
      unsubSync()
    }
  }, [])

  useEffect(() => {
    if (state.isOnline && state.mode === 'local') {
      const schedule = typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? window.requestIdleCallback
        : (cb: () => void) => setTimeout(cb, 50)
      const id = schedule(() => processSyncQueue())
      return () => {
        if (typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
          window.cancelIdleCallback(id as number)
        } else {
          clearTimeout(id as number)
        }
      }
    }
  }, [state.isOnline, state.mode])

  const syncNow = useCallback(async () => {
    if (state.mode === 'local') {
      await processSyncQueue()
    } else {
      await detectMode()
      if (getNetworkState().mode === 'local') {
        await processSyncQueue()
      }
    }
  }, [state.mode])

  const checkConnection = useCallback(async () => {
    await detectMode()
    setState(getNetworkState())
  }, [])

  const clearPending = useCallback(async () => {
    await clearSyncQueue()
    setState((prev) => ({ ...prev, pendingSyncCount: 0 }))
  }, [])

  return {
    isOnline: state.isOnline,
    mode: state.mode,
    localServerUrl: state.localServerUrl,
    pendingCount: state.pendingSyncCount,
    syncStatus,
    syncProgress,
    syncNow,
    checkConnection,
    clearPending,
  }
}
