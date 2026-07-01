'use client'

import { getDB, type SyncQueueItem } from './db'
import { apiOffline } from './api-offline'
import { getNetworkState, setPendingSyncCount } from './network'

export const MAX_RETRIES = 3
const RETRY_DELAYS = [1000, 3000, 8000]

type SyncStatus = 'idle' | 'syncing' | 'error'
type SyncListener = (status: SyncStatus, progress?: { done: number; total: number }) => void

const syncListeners = new Set<SyncListener>()
let syncing = false

export function onSyncChange(listener: SyncListener): () => void {
  syncListeners.add(listener)
  return () => { syncListeners.delete(listener) }
}

function notifySync(status: SyncStatus, progress?: { done: number; total: number }) {
  syncListeners.forEach((fn) => fn(status, progress))
}

export async function addToQueue(item: Omit<SyncQueueItem, 'id' | 'retries' | 'createdAt' | 'lastError'>) {
  const db = getDB()
  await db.syncQueue.add({
    ...item,
    retries: 0,
    createdAt: new Date().toISOString(),
  })
  await updatePendingCount()
  // Si ya estamos conectados al servidor local, intentar sincronizar inmediatamente.
  if (getNetworkState().mode === 'local') {
    processSyncQueue().catch(() => {})
  }
}

export async function updatePendingCount() {
  const db = getDB()
  const count = await db.syncQueue.count()
  setPendingSyncCount(count)
}

async function processQueueItem(item: SyncQueueItem): Promise<boolean> {
  const { entity, operation, entityId, payload } = item

  try {
    switch (operation) {
      case 'create':
        if (entity === 'order') {
          await apiOffline.createOrder(payload)
        } else if (entity === 'payment') {
          if (payload.splits) {
            await apiOffline.createMixedPayment(payload)
          } else {
            await apiOffline.createPayment(payload)
          }
        } else if (entity === 'table_status') {
          await apiOffline.updateTableStatus(entityId, payload.status)
        } else if (entity === 'cash_register_open') {
          await apiOffline.openRegister(payload)
        } else if (entity === 'cash_register_close') {
          await apiOffline.closeRegister(entityId, payload)
        }
        break
      case 'update':
        if (entity === 'table_status') {
          await apiOffline.updateTableStatus(entityId, payload.status)
        }
        break
      default:
        return true
    }
    return true
  } catch (err: any) {
    item.lastError = err.message || 'Error desconocido'
    item.retries++
    if (item.retries < MAX_RETRIES) {
      const db = getDB()
      await db.syncQueue.update(item.id!, { retries: item.retries, lastError: item.lastError })
    }
    return false
  }
}

export async function clearSyncQueue(): Promise<number> {
  const db = getDB()
  const items = await db.syncQueue.orderBy('id').toArray()
  const count = items.length
  for (const item of items) {
    await db.syncQueue.delete(item.id!)
  }
  await updatePendingCount()
  return count
}

export interface SyncQueueSummary {
  total: number
  byEntity: Record<string, number>
  withErrors: number
}

export async function getSyncQueueSummary(): Promise<SyncQueueSummary> {
  const db = getDB()
  const items = await db.syncQueue.orderBy('id').toArray()
  const byEntity: Record<string, number> = {}
  let withErrors = 0
  for (const item of items) {
    const key = `${item.operation} ${item.entity}`
    byEntity[key] = (byEntity[key] || 0) + 1
    if (item.lastError || item.retries > 0) withErrors++
  }
  return { total: items.length, byEntity, withErrors }
}

export async function getFailedSyncItems(): Promise<SyncQueueItem[]> {
  const db = getDB()
  return db.syncQueue.filter((i) => i.retries >= MAX_RETRIES || !!i.lastError).toArray()
}

export async function clearFailedSyncItems(): Promise<number> {
  const db = getDB()
  const items = await getFailedSyncItems()
  for (const item of items) {
    await db.syncQueue.delete(item.id!)
  }
  await updatePendingCount()
  return items.length
}

export async function processSyncQueue(): Promise<{ success: number; failed: number }> {
  if (syncing) return { success: 0, failed: 0 }
  syncing = true
  notifySync('syncing')

  const db = getDB()
  const items = await db.syncQueue.orderBy('id').toArray()

  if (items.length === 0) {
    syncing = false
    notifySync('idle')
    return { success: 0, failed: 0 }
  }

  notifySync('syncing', { done: 0, total: items.length })

  let success = 0
  let failed = 0

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const ok = await processQueueItem(item)

    if (ok) {
      await db.syncQueue.delete(item.id!)
      success++
    } else if (item.retries >= MAX_RETRIES) {
      failed++
    }

    notifySync('syncing', { done: i + 1, total: items.length })

    if (!ok && item.retries < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, RETRY_DELAYS[item.retries - 1] || 8000))
    }
  }

  await updatePendingCount()
  syncing = false

  if (failed > 0) {
    notifySync('error')
  } else {
    notifySync('idle')
  }

  return { success, failed }
}
