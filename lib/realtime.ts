'use client'

import { getLocalServerUrl, type ConnectionMode } from './network'

export interface RealtimeConnection {
  on: (event: string, callback: (payload: any) => void) => void
  off: (event: string) => void
  disconnect: () => void
  subscribe: (channel: string) => Promise<{ ok: boolean }>
}

/**
 * Creates a realtime connection based on the current network mode.
 * - local: uses native WebSocket to the local server's /api/ws/kitchen
 * - offline: returns a noop connection
 */
export async function createRealtime(
  mode: ConnectionMode,
  onModeChange?: (mode: ConnectionMode) => void
): Promise<RealtimeConnection> {
  if (mode === 'offline') {
    return createNoopConnection()
  }
  return createLocalWebSocket(onModeChange)
}

function createLocalWebSocket(onModeChange?: (mode: ConnectionMode) => void): RealtimeConnection {
  const listeners = new Map<string, Set<(payload: any) => void>>()
  let ws: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const connect = () => {
    const localUrl = getLocalServerUrl()
    if (!localUrl) return

    const wsUrl = localUrl.replace(/^http/, 'ws') + '/api/ws/kitchen'
    try {
      ws = new WebSocket(wsUrl)
      ws.onopen = () => {
        const cbs = listeners.get('connected')
        if (cbs) cbs.forEach(cb => cb({}))
      }
      ws.onmessage = (event) => {
        const data = event.data as string
        // Local server broadcasts: "new_order:xxx", "order_updated:xxx", "totals_changed:xxx", "data_changed"
        if (data.startsWith('new_order:') || data.startsWith('order_updated:')) {
          const cbs = listeners.get('order_updated')
          if (cbs) cbs.forEach(cb => cb({ type: 'order_updated', orderId: data.split(':')[1] }))
        }
        if (data.startsWith('totals_changed:')) {
          const regId = data.split(':')[1] || ''
          const cbs = listeners.get('totals_changed')
          if (cbs) cbs.forEach(cb => cb({ regId }))
        }
        if (data.startsWith('register_closed:')) {
          const regId = data.split(':')[1] || ''
          const cbs = listeners.get('register_closed')
          if (cbs) cbs.forEach(cb => cb({ regId }))
        }
        if (data.startsWith('data_changed')) {
          const cbs = listeners.get('data_changed')
          if (cbs) cbs.forEach(cb => cb({}))
        }
      }
      ws.onclose = () => {
        reconnectTimer = setTimeout(connect, 3000)
      }
      ws.onerror = () => {
        ws?.close()
      }
    } catch {
      reconnectTimer = setTimeout(connect, 3000)
    }
  }

  connect()

  return {
    subscribe: async (_channel: string) => ({ ok: true }),
    on: (event: string, callback: (payload: any) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(callback)
    },
    off: (event: string) => {
      listeners.delete(event)
    },
    disconnect: () => {
      if (reconnectTimer) clearTimeout(reconnectTimer)
      ws?.close()
      ws = null
    },
  }
}

function createNoopConnection(): RealtimeConnection {
  return {
    subscribe: async () => ({ ok: false }),
    on: () => {},
    off: () => {},
    disconnect: () => {},
  }
}
