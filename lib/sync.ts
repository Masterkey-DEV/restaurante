'use client'

import { getDB, type SyncQueueItem } from './db'
import { apiFetch } from './api-offline'
import { getNetworkState, setPendingSyncCount } from './network'
import type { Order, Payment, CashRegister, Table } from './types'

export const MAX_RETRIES = 3
const RETRY_DELAYS = [1000, 3000, 8000]
const ID_MAP_KEY = 'idMap'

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

// ── Raw API calls used by the sync processor (avoid re-queueing logic) ──

async function rawCreateOrder(payload: any): Promise<Order> {
  return apiFetch<Order>('/orders', { method: 'POST', body: JSON.stringify(payload) })
}

async function rawCreatePayment(payload: any): Promise<Payment> {
  return apiFetch<Payment>('/payments', { method: 'POST', body: JSON.stringify(payload) })
}

async function rawCreateMixedPayment(payload: any): Promise<{ payments: Payment[]; change: number }> {
  return apiFetch<{ payments: Payment[]; change: number }>('/payments/mixed', { method: 'POST', body: JSON.stringify(payload) })
}

async function rawOpenRegister(payload: any): Promise<CashRegister> {
  return apiFetch<CashRegister>('/cash-register/open', { method: 'POST', body: JSON.stringify(payload) })
}

async function rawCloseRegister(id: string, payload: any): Promise<CashRegister> {
  return apiFetch<CashRegister>(`/cash-register/close/${id}`, { method: 'POST', body: JSON.stringify(payload) })
}

async function rawUpdateTableStatus(id: string, status: string): Promise<Table> {
  return apiFetch<Table>(`/tables/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
}

async function rawGetCurrentRegister(): Promise<CashRegister | null> {
  return apiFetch<CashRegister | null>('/cash-register/current')
}

// ── ID mapping between local offline IDs and server IDs ──

async function loadIdMap(): Promise<Record<string, string>> {
  try {
    const db = getDB()
    const meta = await db.meta.get(ID_MAP_KEY)
    return meta?.value || {}
  } catch {
    return {}
  }
}

async function saveIdMap(map: Record<string, string>) {
  try {
    const db = getDB()
    await db.meta.put({ key: ID_MAP_KEY, value: map })
  } catch {}
}

function resolveLocalRefs(item: SyncQueueItem, map: Record<string, string>): SyncQueueItem {
  const resolved: SyncQueueItem = { ...item, payload: item.payload ? { ...item.payload } : item.payload }
  if (resolved.entityId?.startsWith('local_') && map[resolved.entityId]) {
    resolved.entityId = map[resolved.entityId]
  }
  if (resolved.payload?.order_id?.startsWith('local_') && map[resolved.payload.order_id]) {
    resolved.payload.order_id = map[resolved.payload.order_id]
  }
  if (Array.isArray(resolved.payload?.order_actions)) {
    resolved.payload.order_actions = resolved.payload.order_actions.map((oa: any) => ({
      ...oa,
      order_id: oa.order_id?.startsWith('local_') && map[oa.order_id] ? map[oa.order_id] : oa.order_id,
    }))
  }
  return resolved
}

// ── Queue operations ──

export async function addToQueue(item: Omit<SyncQueueItem, 'id' | 'retries' | 'createdAt' | 'lastError'>) {
  const db = getDB()
  await db.syncQueue.add({
    ...item,
    retries: 0,
    createdAt: new Date().toISOString(),
  })
  await updatePendingCount()
  if (getNetworkState().mode === 'local') {
    processSyncQueue().catch(() => {})
  }
}

export async function updatePendingCount() {
  const db = getDB()
  const count = await db.syncQueue.count()
  setPendingSyncCount(count)
}

interface ProcessResult {
  ok: boolean
  serverId?: string
  error?: string
  defer?: boolean
}

async function processQueueItem(item: SyncQueueItem, idMap: Record<string, string>): Promise<ProcessResult> {
  const { entity, operation, entityId, payload } = item

  try {
    switch (operation) {
      case 'create':
        if (entity === 'order') {
          const order = await rawCreateOrder(payload)
          if (order?.id && entityId.startsWith('local_')) {
            idMap[entityId] = order.id
          }
          return { ok: true }
        }
        if (entity === 'payment') {
          if (payload?.splits) {
            await rawCreateMixedPayment(payload)
          } else {
            await rawCreatePayment(payload)
          }
          return { ok: true }
        }
        if (entity === 'cash_register_open') {
          const reg = await rawOpenRegister(payload)
          if (reg?.id && entityId.startsWith('local_')) {
            idMap[entityId] = reg.id
          }
          return { ok: true }
        }
        if (entity === 'cash_register_close') {
          await rawCloseRegister(entityId, payload)
          return { ok: true }
        }
        if (entity === 'table_status') {
          await rawUpdateTableStatus(entityId, payload.status)
          return { ok: true }
        }
        break
      case 'update':
        if (entity === 'table_status') {
          await rawUpdateTableStatus(entityId, payload.status)
          return { ok: true }
        }
        break
      default:
        return { ok: true }
    }
    return { ok: true }
  } catch (err: any) {
    const msg = err.message || 'Error desconocido'

    // Dependency errors: defer so dependencies can be created first.
    if (msg.includes('Pedido no encontrado') && payload?.order_id?.startsWith('local_')) {
      return { ok: false, defer: true, error: msg }
    }
    if (msg.includes('Caja no encontrada') && entityId.startsWith('local_')) {
      return { ok: false, defer: true, error: msg }
    }
    if (msg.includes('No hay caja abierta')) {
      return { ok: false, defer: true, error: msg }
    }

    // Already open register: map to the existing open register and consider synced.
    if (msg.includes('Ya hay una caja abierta') && entity === 'cash_register_open') {
      try {
        const current = await rawGetCurrentRegister()
        if (current?.id && entityId.startsWith('local_')) {
          idMap[entityId] = current.id
        }
        return { ok: true }
      } catch {
        return { ok: false, defer: true, error: msg }
      }
    }

    return { ok: false, error: msg }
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

  const idMap = await loadIdMap()

  // Sort by dependency: open registers first, then orders, then dependents.
  const priority = (item: SyncQueueItem) => {
    if (item.entity === 'cash_register_open') return 0
    if (item.entity === 'order') return 1
    return 2
  }
  items.sort((a, b) => priority(a) - priority(b) || (a.id! - b.id!))

  notifySync('syncing', { done: 0, total: items.length })

  let success = 0
  let failed = 0

  for (let i = 0; i < items.length; i++) {
    const originalItem = items[i]
    const item = resolveLocalRefs(originalItem, idMap)
    const result = await processQueueItem(item, idMap)

    if (result.ok) {
      await db.syncQueue.delete(originalItem.id!)
      success++
    } else if (result.defer) {
      // Keep item for next run; store error for visibility but don't burn retries.
      if (result.error) {
        await db.syncQueue.update(originalItem.id!, { lastError: result.error })
      }
    } else {
      originalItem.retries = (originalItem.retries || 0) + 1
      originalItem.lastError = result.error || 'Error desconocido'
      if (originalItem.retries < MAX_RETRIES) {
        await db.syncQueue.update(originalItem.id!, { retries: originalItem.retries, lastError: originalItem.lastError })
      }
      failed++
    }

    notifySync('syncing', { done: i + 1, total: items.length })

    if (!result.ok && !result.defer && originalItem.retries < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, RETRY_DELAYS[originalItem.retries - 1] || 8000))
    }
  }

  await saveIdMap(idMap)
  await updatePendingCount()
  syncing = false

  if (failed > 0) {
    notifySync('error')
  } else {
    notifySync('idle')
  }

  return { success, failed }
}
