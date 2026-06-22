'use client'

import Dexie, { type EntityTable } from 'dexie'
import type { Product, Category, Table, InventoryItem, RecipeIngredient, Supplier, RestaurantConfig, Order, Payment, Invoice, AppUser, CashRegister, DashboardData, CachedDashboard, CachedReport } from '@/lib/types'

export interface CachedOrder extends Order {
  _localId?: string
  _synced: boolean
}

export interface SyncQueueItem {
  id?: number
  operation: 'create' | 'update' | 'delete'
  entity: string
  entityId: string
  payload: any
  createdAt: string
  retries: number
  lastError?: string
}

export interface CachedSession {
  token: string
  user: AppUser
  savedAt: string
}

export interface SyncMeta {
  key: string
  lastSyncAt: string
}

class RestoProDB extends Dexie {
  products!: EntityTable<Product, 'id'>
  categories!: EntityTable<Category, 'id'>
  restaurantTables!: EntityTable<Table, 'id'>
  config!: EntityTable<RestaurantConfig, 'id'>
  session!: EntityTable<CachedSession, 'token'>
  localOrders!: EntityTable<CachedOrder, 'id'>
  orderItems!: EntityTable<any, 'id'>
  payments!: EntityTable<Payment, 'id'>
  invoices!: EntityTable<Invoice, 'id'>
  syncQueue!: EntityTable<SyncQueueItem, 'id'>
  dashboard!: EntityTable<CachedDashboard, 'id'>
  reports!: EntityTable<CachedReport, 'id'>
  inventory!: EntityTable<InventoryItem, 'id'>
  recipes!: EntityTable<RecipeIngredient, 'id'>
  suppliers!: EntityTable<Supplier, 'id'>
  cashRegisters!: EntityTable<CashRegister, 'id'>
  meta!: EntityTable<SyncMeta, 'key'>

  constructor() {
    super('restopro_offline')
    this.version(1).stores({
      products: 'id, code, category_id, active',
      categories: 'id, active',
      restaurantTables: 'id, table_number, status',
      config: 'id',
      session: 'token',
      localOrders: 'id, _localId, status, user_id, _synced',
      orderItems: 'id, order_id, product_id, status',
      payments: 'id, order_id, type',
      invoices: 'id, order_id, invoice_number',
      syncQueue: '++id, entity, entityId, operation',
      dashboard: 'id',
      reports: 'id',
      inventory: 'id, product_id',
      recipes: 'id, product_id, inventory_id',
      suppliers: 'id, active',
      cashRegisters: 'id, user_id, status',
      meta: 'key',
    })
  }
}

let dbInstance: RestoProDB | null = null

export function getDB(): RestoProDB {
  if (typeof window === 'undefined') {
    throw new Error('IndexedDB solo disponible en el cliente')
  }
  if (!dbInstance) {
    dbInstance = new RestoProDB()
  }
  return dbInstance
}

export { RestoProDB }

const TTL_MS = 7 * 24 * 60 * 60 * 1000

export async function cleanupStaleCache() {
  if (typeof window === 'undefined') return
  try {
    const db = getDB()
    const cutoff = new Date(Date.now() - TTL_MS).toISOString()

    const oldReports = await db.reports.filter(r => (r as any).cachedAt && (r as any).cachedAt < cutoff).toArray()
    for (const r of oldReports) await db.reports.delete(r.id)

    const oldDashboard = await db.dashboard.filter(d => (d as any).from && (d as any).from < cutoff).toArray()
    for (const d of oldDashboard) await db.dashboard.delete(d.id)

    const oldSession = await db.session.filter(s => s.savedAt < cutoff).toArray()
    for (const s of oldSession) await db.session.delete(s.token)

    const syncedOrders = await db.localOrders.filter(o => o._synced === true).toArray()
    const oldSynced = syncedOrders.filter(o => o.created_at && o.created_at < cutoff)
    for (const o of oldSynced) await db.localOrders.delete(o.id)

    const completedItems = await db.syncQueue.filter(i => (i as any).createdAt && (i as any).createdAt < cutoff).toArray()
    for (const i of completedItems) await db.syncQueue.delete(i.id!)
  } catch {}
}
