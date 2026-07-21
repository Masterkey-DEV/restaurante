'use client'

import { getDB, type CachedOrder } from './db'
import { getActiveApiUrl as getActiveApiUrlFromNetwork, getNetworkState, detectMode } from './network'
import { addToQueue } from './sync'
import type {
  Product, Category, Table, InventoryItem, RecipeIngredient, Supplier,
  RestaurantConfig, Order, Payment, TiqueteraUser, TiqueteraUsage, Invoice, AppUser, CashRegister,
  DashboardData, SalesReport, CashierReport, ApiListResponse, AuthResponse, UserProfile,
} from '@/lib/types'

function generateLocalId(): string {
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function isOnline(): boolean {
  return getNetworkState().mode === 'local'
}

function getMode() {
  return getNetworkState().mode
}

export function getActiveApiUrl(): string {
  return getActiveApiUrlFromNetwork()
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = getActiveApiUrl()
  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> || {}),
  }

  const res = await fetch(`${url}${path}`, { ...options, headers })
  if (!res.ok) {
    let errMsg = 'Error de conexión'
    try {
      const err = await res.json()
      errMsg = String(err?.error || err?.message || `HTTP ${res.status}`)
    } catch {}
    throw new Error(errMsg)
  }

  const contentType = res.headers.get('content-type')
  if (contentType?.includes('application/json')) return res.json()
  return res.text() as unknown as T
}

async function cacheProducts(products: Product[]) {
  try { const db = getDB(); await db.products.bulkPut(products) } catch {}
}
async function cacheCategories(categories: Category[]) {
  try { const db = getDB(); await db.categories.bulkPut(categories) } catch {}
}
async function cacheTables(tables: Table[]) {
  try { const db = getDB(); await db.restaurantTables.bulkPut(tables) } catch {}
}
async function cacheConfig(config: RestaurantConfig) {
  try {
    const db = getDB()
    if (config.id) await db.config.put(config)
    else await db.config.put({ ...config, id: 'default' })
  } catch {}
}
async function cacheInventory(items: InventoryItem[]) {
  try { const db = getDB(); await db.inventory.bulkPut(items) } catch {}
}
async function cacheRecipes(recipes: RecipeIngredient[]) {
  try { const db = getDB(); await db.recipes.bulkPut(recipes) } catch {}
}
async function cacheSuppliers(suppliers: Supplier[]) {
  try { const db = getDB(); await db.suppliers.bulkPut(suppliers) } catch {}
}
async function cacheDashboard(data: DashboardData) {
  try { const db = getDB(); await db.dashboard.put({ ...data, id: 'current' }) } catch {}
}
async function cacheReport(key: string, data: any) {
  try { const db = getDB(); await db.reports.put({ id: key, data, cachedAt: new Date().toISOString() }) } catch {}
}

function reportCacheKey(prefix: string, from?: string, to?: string): string {
  return `${prefix}:${from || 'all'}:${to || 'now'}`
}

export const apiOffline = {
  // ── Auth ────────────────────────────────────────────
  login: async (email: string, password: string): Promise<AuthResponse> => {
    await detectMode()
    if (isOnline()) {
      try {
        const res = await apiFetch<AuthResponse>('/auth/login', {
          method: 'POST', body: JSON.stringify({ email, password }),
        })
        try {
          const db = getDB()
          await db.session.put({ token: res.accessToken, user: res.user as any, savedAt: new Date().toISOString() })
        } catch {}
        return res
      } catch (e: any) {
        if (e.message?.includes('fetch') || e.message?.includes('Network') || e.message?.includes('conexión')) {
          await detectMode()
          if (isOnline()) throw e
        } else {
          throw e
        }
      }
    }
    const db = getDB()
    const cached = await db.session.toCollection().first()
    if (cached && cached.user.email === email) {
      localStorage.setItem('accessToken', cached.token)
      return { accessToken: cached.token, user: cached.user as any }
    }
    throw new Error('Sin conexión. No hay sesión guardada para este usuario.')
  },

  me: async (): Promise<UserProfile> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<UserProfile>('/auth/me') } catch { await detectMode() }
    }
    const db = getDB()
    const cached = await db.session.toCollection().first()
    if (cached?.user) return cached.user as any
    throw new Error('Sin conexión. Inicie sesión primero con conexión a internet.')
  },

  // ── Categories ──────────────────────────────────────
  getCategories: async (page = 1): Promise<ApiListResponse<Category>> => {
    await detectMode()
    if (isOnline()) {
      try {
        const res = await apiFetch<ApiListResponse<Category>>(`/categories?page=${page}`)
        await cacheCategories(res.data)
        return res
      } catch { await detectMode() }
    }
    const db = getDB()
    const data = await db.categories.filter(c => c.active !== false).toArray()
    return { data, count: data.length, page, pageSize: data.length }
  },
  getCategory: (id: string) => isOnline() ? apiFetch<Category>(`/categories/${id}`) : Promise.reject(new Error('Sin conexión')),
  createCategory: (data: Partial<Category>) => apiFetch<Category>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: Partial<Category>) => apiFetch<Category>(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (id: string) => apiFetch<{ success: boolean }>(`/categories/${id}`, { method: 'DELETE' }),

  // ── Products ────────────────────────────────────────
  getProducts: async (params?: { page?: number; category_id?: string; active?: boolean; search?: string }): Promise<ApiListResponse<Product>> => {
    await detectMode()
    if (isOnline()) {
      const sp = new URLSearchParams()
      if (params?.page) sp.set('page', String(params.page))
      if (params?.category_id) sp.set('category_id', params.category_id)
      if (params?.active !== undefined) sp.set('active', String(params.active))
      if (params?.search) sp.set('search', params.search)
      try {
        const res = await apiFetch<ApiListResponse<Product>>(`/products?${sp}`)
        await cacheProducts(res.data)
        return res
      } catch { await detectMode() }
    }
    const db = getDB()
    let collection = db.products.toCollection()
    if (params?.active !== undefined) collection = collection.filter(p => p.active === params.active)
    if (params?.category_id) collection = collection.filter(p => p.category_id === params.category_id)
    let data = await collection.toArray()
    if (params?.search) {
      const s = params.search.toLowerCase()
      data = data.filter(p => p.name.toLowerCase().includes(s) || p.code?.toLowerCase().includes(s))
    }
    return { data, count: data.length, page: params?.page, pageSize: data.length }
  },
  getProduct: (id: string) => apiFetch<Product>(`/products/${id}`),
  createProduct: (data: Partial<Product>) => apiFetch<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: Partial<Product>) => apiFetch<Product>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteProduct: (id: string) => apiFetch<{ message: string }>(`/products/${id}`, { method: 'DELETE' }),

  // ── Tables ──────────────────────────────────────────
  getTables: async (page = 1): Promise<ApiListResponse<Table>> => {
    await detectMode()
    if (isOnline()) {
      try {
        const res = await apiFetch<ApiListResponse<Table>>(`/tables?page=${page}`)
        await cacheTables(res.data)
        return res
      } catch { await detectMode() }
    }
    const db = getDB()
    const data = await db.restaurantTables.toArray()
    return { data, count: data.length, page, pageSize: data.length }
  },
  getTable: (id: string) => apiFetch<Table>(`/tables/${id}`),
  createTable: (data: Partial<Table>) => apiFetch<Table>('/tables', { method: 'POST', body: JSON.stringify(data) }),
  updateTable: (id: string, data: Partial<Table>) => apiFetch<Table>(`/tables/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateTableStatus: async (id: string, status: string): Promise<Table> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<Table>(`/tables/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }) }
      catch { await detectMode() }
    }
    const db = getDB()
    await db.restaurantTables.update(id, { status: status as any })
    await addToQueue({ operation: 'update', entity: 'table_status', entityId: id, payload: { status } })
    return (await db.restaurantTables.get(id))!
  },
  deleteTable: (id: string) => apiFetch<{ message: string }>(`/tables/${id}`, { method: 'DELETE' }),

  // ── Cash Register ───────────────────────────────────
  getCurrentRegister: async (): Promise<CashRegister | null> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<CashRegister | null>('/cash-register/current') } catch { await detectMode() }
    }
    const db = getDB()
    return await db.cashRegisters.filter(r => r.status === 'open').first() || null
  },
  getRegisterDebug: () => apiFetch<any>('/cash-register/debug'),
  getRegisterHistory: async (): Promise<CashRegister[]> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<CashRegister[]>('/cash-register/history') } catch { await detectMode() }
    }
    return await getDB().cashRegisters.toArray()
  },
  openRegister: async (data: { initial_amount: number; observations?: string }): Promise<CashRegister> => {
    await detectMode()
    if (isOnline()) {
      try {
        const res = await apiFetch<CashRegister>('/cash-register/open', { method: 'POST', body: JSON.stringify(data) })
        try { const db = getDB(); await db.cashRegisters.put(res) } catch {}
        return res
      } catch { await detectMode() }
    }
    const localRegister: CashRegister = {
      id: generateLocalId(), user_id: '', initial_amount: data.initial_amount,
      total_sales: 0, total_manual_expenses: 0, total_manual_income: 0,
      expected_cash: data.initial_amount, counted_cash: null, difference: null,
      status: 'open', opened_at: new Date().toISOString(), closed_at: null, observations: data.observations || null,
    }
    const db = getDB()
    await db.cashRegisters.put(localRegister)
    await addToQueue({ operation: 'create', entity: 'cash_register_open', entityId: localRegister.id, payload: data })
    return localRegister
  },
  closeRegister: async (id: string, data: { counted_cash: number; observations?: string }): Promise<CashRegister> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<CashRegister>(`/cash-register/close/${id}`, { method: 'POST', body: JSON.stringify(data) }) } catch { await detectMode() }
    }
    const db = getDB()
    const reg = await db.cashRegisters.get(id)
    await db.cashRegisters.update(id, {
      status: 'closed' as any, counted_cash: data.counted_cash,
      difference: reg ? data.counted_cash - reg.expected_cash : 0,
      closed_at: new Date().toISOString(), observations: data.observations || null,
    } as any)
    await addToQueue({ operation: 'create', entity: 'cash_register_close', entityId: id, payload: data })
    return (await db.cashRegisters.get(id))!
  },
  getPendingOrders: () => apiFetch<any[]>('/orders/pending'),

  // ── Orders ──────────────────────────────────────────
  mergeTables: (table_ids: string[]) => apiFetch<any>('/orders/merge-tables', { method: 'POST', body: JSON.stringify({ table_ids }) }),
  splitBill: (data: any) => apiFetch<any>('/orders/split-bill', { method: 'POST', body: JSON.stringify(data) }),
  getOrders: (params?: any) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.status) sp.set('status', params.status)
    if (params?.table_id) sp.set('table_id', params.table_id)
    return apiFetch<ApiListResponse<Order>>(`/orders?${sp}`)
  },
  getOrder: (id: string) => apiFetch<Order>(`/orders/${id}`),

  createOrder: async (data: Partial<Order>): Promise<Order> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }) } catch { await detectMode() }
    }
    const localId = generateLocalId()
    const localOrder: CachedOrder = {
      id: localId, _synced: false, user_id: '',
      status: data.status || 'EN_COLA_COCINA', subtotal: data.subtotal || 0,
      discount: data.discount || 0, iva: data.iva || 0,
      delivery_fee: data.delivery_fee || 0, container_fee: data.container_fee || 0,
      total: data.total || 0,
      notes: data.notes, table_id: data.table_id, table_ids: data.table_ids,
      items: data.items, order_items: [], created_at: new Date().toISOString(),
    }
    const db = getDB()
    await db.localOrders.put(localOrder)
    if (data.items) {
      for (const item of data.items) {
        await db.orderItems.put({
          id: generateLocalId(), order_id: localId, product_id: item.product_id,
          quantity: item.quantity, unit_price: item.unit_price,
          discount: item.discount || 0, notes: item.notes || '', status: 'pendiente', products: { name: '' },
        })
      }
    }
    await addToQueue({ operation: 'create', entity: 'order', entityId: localId, payload: data })
    return localOrder as unknown as Order
  },

  addItemsToOrder: async (orderId: string, items: { product_id: string; quantity: number; unit_price: number; notes?: string }[]): Promise<Order> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<Order>(`/orders/${orderId}/add-items`, { method: 'POST', body: JSON.stringify({ items }) }) } catch { await detectMode() }
    }
    const db = getDB()
    for (const item of items) {
      await db.orderItems.put({
        id: generateLocalId(), order_id: orderId, product_id: item.product_id,
        quantity: item.quantity, unit_price: item.unit_price,
        discount: 0, notes: item.notes || '', status: 'pendiente', products: { name: '' },
      })
    }
    return (await db.localOrders.get(orderId)) as unknown as Order
  },
  updateOrderStatus: (id: string, status: string) => apiFetch<Order>(`/orders/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // ── Kitchen ─────────────────────────────────────────
  getKitchenQueue: () => apiFetch<any[]>('/kitchen/queue'),
  getKitchenReady: () => apiFetch<any[]>('/kitchen/ready'),
  acceptOrder: (id: string) => apiFetch<any>(`/kitchen/accept/${id}`, { method: 'POST' }),
  markOrderReady: (id: string) => apiFetch<any>(`/kitchen/mark-ready/${id}`, { method: 'POST' }),
  updateItemStatus: (id: string, status: string) => apiFetch<any>(`/kitchen/item-status/${id}`, { method: 'POST', body: JSON.stringify({ status }) }),

  // ── Payments ────────────────────────────────────────
  getOrderPayments: (orderId: string) => apiFetch<Payment[]>(`/payments/order/${orderId}`),
  createPayment: async (data: Partial<Payment>): Promise<Payment> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<Payment>('/payments', { method: 'POST', body: JSON.stringify(data) }) } catch { await detectMode() }
    }
    const localPayment: Payment = {
      id: generateLocalId(), order_id: data.order_id!, type: data.type!,
      amount: data.amount!, reference: data.reference, user_id: '', created_at: new Date().toISOString(),
    }
    const db = getDB()
    await db.payments.put(localPayment)
    await addToQueue({ operation: 'create', entity: 'payment', entityId: localPayment.id, payload: data })
    return localPayment
  },

  createMixedPayment: async (data: {
    order_id: string; splits: { type: string; amount: number; reference?: string; tiquetera_user_id?: string }[]
    customer_name?: string; customer_document_type?: string; customer_document_number?: string
    customer_email?: string; customer_phone?: string; customer_address?: string
  }): Promise<{ payments: Payment[]; change: number }> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<{ payments: Payment[]; change: number }>('/payments/mixed', { method: 'POST', body: JSON.stringify(data) }) } catch { await detectMode() }
    }
    const db = getDB()
    const payments: Payment[] = []
    for (const split of data.splits) {
      const p: Payment = {
        id: generateLocalId(), order_id: data.order_id, type: split.type,
        amount: split.amount, reference: split.reference, user_id: '', created_at: new Date().toISOString(),
      }
      await db.payments.put(p)
      payments.push(p)
    }
    await addToQueue({ operation: 'create', entity: 'payment', entityId: data.order_id, payload: data })
    return { payments, change: 0 }
  },

  // ── Tiquetera (meal subscriptions) ──────────────────
  getTiqueteraUsers: (activeOnly = false) => apiFetch<ApiListResponse<TiqueteraUser>>(`/tiquetera/users?active_only=${activeOnly}`),
  getTiqueteraUser: (id: string) => apiFetch<{ user: TiqueteraUser; usages: TiqueteraUsage[] }>(`/tiquetera/users/${id}`),
  createTiqueteraUser: (data: Partial<TiqueteraUser>) => apiFetch<TiqueteraUser>('/tiquetera/users', { method: 'POST', body: JSON.stringify(data) }),
  updateTiqueteraUser: (id: string, data: Partial<TiqueteraUser>) => apiFetch<TiqueteraUser>(`/tiquetera/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTiqueteraUser: (id: string) => apiFetch<{ success: boolean }>(`/tiquetera/users/${id}`, { method: 'DELETE' }),

  // ── Invoices ────────────────────────────────────────
  getInvoices: async (params?: any): Promise<ApiListResponse<Invoice>> => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize))
    if (params?.status) sp.set('status', params.status)
    if (params?.search) sp.set('search', params.search)
    if (params?.sort_by) sp.set('sort_by', params.sort_by)
    if (params?.sort_order) sp.set('sort_order', params.sort_order)
    if (params?.from) sp.set('from', params.from)
    if (params?.to) sp.set('to', params.to)
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<ApiListResponse<Invoice>>(`/invoices?${sp}`) } catch { await detectMode() }
    }
    const db = getDB()
    const data = await db.invoices.toArray()
    return { data, count: data.length }
  },
  getInvoiceByOrderId: (orderId: string) => apiFetch<Invoice | null>(`/invoices?order_id=${orderId}`),
  getInvoice: (id: string) => apiFetch<Invoice>(`/invoices/${id}`),
  createInvoice: (data: Partial<Invoice>) => apiFetch<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(data) }),
  createCreditNote: (data: any) => apiFetch<any>('/invoices/credit-note', { method: 'POST', body: JSON.stringify(data) }),
  getCreditNotes: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<{ data: any[] }>(`/invoices/credit-notes?${sp}`)
  },
  resendInvoiceEmail: (id: string) => apiFetch<{ message: string }>(`/invoices/resend-email/${id}`, { method: 'POST' }),

  // ── Inventory ───────────────────────────────────────
  getInventory: async (): Promise<InventoryItem[]> => {
    await detectMode()
    if (isOnline()) {
      try { const data = await apiFetch<InventoryItem[]>('/inventory'); await cacheInventory(data); return data } catch { await detectMode() }
    }
    return await getDB().inventory.toArray()
  },
  getLowStock: async (): Promise<InventoryItem[]> => {
    await detectMode()
    if (isOnline()) {
      try { return await apiFetch<InventoryItem[]>('/inventory/low-stock') } catch { await detectMode() }
    }
    return await getDB().inventory.filter(i => i.stock_current <= i.stock_minimum).toArray()
  },
  createInventory: (data: Partial<InventoryItem>) => apiFetch<InventoryItem>('/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateInventory: (id: string, data: Partial<InventoryItem>) => apiFetch<InventoryItem>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  createMovement: (data: any) => apiFetch<any>('/inventory/movement', { method: 'POST', body: JSON.stringify(data) }),
  getMovements: (page = 1) => apiFetch<ApiListResponse<any>>(`/inventory/movements?page=${page}`),

  // ── Suppliers ───────────────────────────────────────
  getSuppliers: async (): Promise<Supplier[]> => {
    await detectMode()
    if (isOnline()) {
      try { const data = await apiFetch<Supplier[]>('/suppliers'); await cacheSuppliers(data); return data } catch { await detectMode() }
    }
    return await getDB().suppliers.toArray()
  },
  createSupplier: (data: Partial<Supplier>) => apiFetch<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: Partial<Supplier>) => apiFetch<Supplier>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSupplier: (id: string) => apiFetch<{ message: string }>(`/suppliers/${id}`, { method: 'DELETE' }),

  // ── Reports ─────────────────────────────────────────
  getSalesReport: async (from?: string, to?: string): Promise<SalesReport> => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from); if (to) sp.set('to', to)
    const cacheKey = reportCacheKey('sales', from, to)
    await detectMode()
    if (isOnline()) {
      try { const res = await apiFetch<SalesReport>(`/reports/sales?${sp}`); await cacheReport(cacheKey, res); return res } catch { await detectMode() }
    }
    const db = getDB(); const cached = await db.reports.get(cacheKey)
    if (cached) return cached.data
    return { orders: [], total: 0, count: 0, tiqueteraCount: 0, tiqueteraTotal: 0 }
  },
  getSalesByCashier: async (from?: string, to?: string): Promise<CashierReport> => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    const cacheKey = reportCacheKey('by-cashier', from, to)
    await detectMode()
    if (isOnline()) {
      try { const res = await apiFetch<CashierReport>(`/reports/by-cashier?${sp}`); await cacheReport(cacheKey, res); return res } catch { await detectMode() }
    }
    const db = getDB(); const cached = await db.reports.get(cacheKey)
    if (cached) return cached.data
    return { cashiers: [], from: from || '', to: to || '' }
  },
  getTopProducts: async (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    const cacheKey = reportCacheKey('top-products', from, to)
    await detectMode()
    if (isOnline()) {
      try { const res = await apiFetch<any>(`/reports/top-products?${sp}`); await cacheReport(cacheKey, res); return res } catch { await detectMode() }
    }
    const db = getDB(); const cached = await db.reports.get(cacheKey)
    if (cached) return cached.data
    return { top: [], bottom: [] }
  },
  getProfitReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<any>(`/reports/profit?${sp}`)
  },
  getProductProfitabilityReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<any>(`/reports/product-profitability?${sp}`)
  },
  getProductHourReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<any>(`/reports/product-hour?${sp}`)
  },
  getCategoryPaymentReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<any>(`/reports/category-payment?${sp}`)
  },
  getRecipeVarianceReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<any>(`/reports/recipe-variance?${sp}`)
  },
  getReportCsv: (from?: string, to?: string) => {
    const sp = new URLSearchParams(); if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<string>(`/reports/export/csv?${sp}`)
  },
  getMonthlyExport: async (year: number, month: number): Promise<Blob> => {
    const url = `${getActiveApiUrl()}/reports/export/monthly?year=${year}&month=${month}`
    const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) {
      let errMsg = 'Error al exportar'
      try {
        const err = await res.json()
        errMsg = String(err?.error || err?.message || `HTTP ${res.status}`)
      } catch {}
      throw new Error(errMsg)
    }
    return res.blob()
  },

  // ── Notifications ───────────────────────────────────
  getNotifications: () => apiFetch<any[]>('/notifications'),
  getUnreadNotifications: () => apiFetch<ApiListResponse<any>>('/notifications/unread'),
  markNotificationRead: (id: string) => apiFetch<any>(`/notifications/read/${id}`, { method: 'PATCH' }),
  markAllNotificationsRead: () => apiFetch<{ message: string }>('/notifications/read-all', { method: 'PATCH' }),

  // ── Audit ───────────────────────────────────────────
  getAuditLogs: (page = 1, pageSize = 50, params?: any) => {
    const sp = new URLSearchParams()
    sp.set('page', String(page)); sp.set('pageSize', String(pageSize))
    if (params?.entity) sp.set('entity', params.entity)
    if (params?.user_id) sp.set('user_id', params.user_id)
    if (params?.from) sp.set('from', params.from); if (params?.to) sp.set('to', params.to)
    return apiFetch<ApiListResponse<any>>(`/audit?${sp}`)
  },

  // ── Users ───────────────────────────────────────────
  getUsers: () => apiFetch<AppUser[]>('/users'),
  createUser: (data: any) => apiFetch<AppUser>('/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: any) => apiFetch<any>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteUser: (id: string) => apiFetch<{ success: boolean }>(`/users/${id}`, { method: 'DELETE' }),

  // ── Config ──────────────────────────────────────────
  getConfig: async (): Promise<RestaurantConfig> => {
    await detectMode()
    if (isOnline()) {
      try { const res = await apiFetch<RestaurantConfig>('/config'); await cacheConfig(res); return res } catch { await detectMode() }
    }
    const db = getDB(); const cached = await db.config.get('default')
    if (cached) return cached
    return { business_name: 'Restaurante', nit: '', address: '', phone: '', iva_percentage: 19, include_iva: true, suggested_tip: 10, invoice_prefix: 'FAC', logo_path: undefined }
  },
  updateConfig: (data: Partial<RestaurantConfig>) => apiFetch<RestaurantConfig>('/config', { method: 'PUT', body: JSON.stringify(data) }),
  uploadBusinessLogo: (file: File) => {
    const formData = new FormData()
    formData.append('image', file)
    return apiFetch<{ success: boolean; filename: string; url: string }>('/upload/business-logo', { method: 'POST', body: formData })
  },

  // ── Recipes ─────────────────────────────────────────
  getRecipes: async (productId?: string): Promise<RecipeIngredient[]> => {
    await detectMode()
    if (isOnline()) {
      const path = productId ? `/recipes/${productId}` : '/recipes'
      try { const res = await apiFetch<RecipeIngredient[]>(path); await cacheRecipes(res); return res } catch { await detectMode() }
    }
    const db = getDB()
    if (productId) return await db.recipes.where({ product_id: productId }).toArray()
    return await db.recipes.toArray()
  },
  createRecipe: (data: any) => apiFetch<RecipeIngredient>('/recipes', { method: 'POST', body: JSON.stringify(data) }),
  updateRecipe: (id: string, data: Partial<RecipeIngredient>) => apiFetch<RecipeIngredient>(`/recipes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteRecipe: (id: string) => apiFetch<{ message: string }>(`/recipes/${id}`, { method: 'DELETE' }),

  // ── Dashboard ───────────────────────────────────────
  getDashboard: async (): Promise<DashboardData> => {
    await detectMode()
    if (isOnline()) {
      try { const res = await apiFetch<DashboardData>('/dashboard'); await cacheDashboard(res); return res } catch { await detectMode() }
    }
    const db = getDB(); const cached = await db.dashboard.get('current')
    if (cached) return cached
    return { totalSales: 0, orderCount: 0, tiqueteraOrders: 0, tiqueteraTotal: 0, costOfSales: 0, totalExpenses: 0, totalManualIncome: 0, freeTables: 0, occupiedTables: 0, totalTables: 0, lowStock: [], pendingInvoices: [], from: new Date().toISOString(), to: new Date().toISOString() }
  },
  getDashboardAnalytics: (from: string, to: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from); if (to) sp.set('to', to)
    return apiFetch<DashboardData>(`/dashboard?${sp}`)
  },

  // ── Manual cash movements ───────────────────────────
  createRegisterMovement: (data: any) => apiFetch<any>('/cash-register/movement', { method: 'POST', body: JSON.stringify(data) }),

  // ── Register history ────────────────────────────────
  getRegisterHistoryFiltered: (params?: any) => {
    const sp = new URLSearchParams()
    if (params?.from) sp.set('from', params.from); if (params?.to) sp.set('to', params.to)
    if (params?.user_id) sp.set('user_id', params.user_id)
    return apiFetch<any[]>(`/cash-register/history?${sp}`)
  },
  getRegisterHistoryDetail: (id: string) => apiFetch<any>(`/cash-register/${id}/detail`),
  autoCloseRegisters: () => apiFetch<any>('/cash-register/auto-close', { method: 'POST' }),

  // ── Analytics ───────────────────────────────────────
  getAnalyticsDailySummary: (date?: string) => {
    const sp = new URLSearchParams(); if (date) sp.set('date', date)
    return apiFetch<any>(`/analytics/daily?${sp}`)
  },
  getAnalyticsRange: (from: string, to: string) => apiFetch<any[]>(`/analytics/range?from=${from}&to=${to}`),
  refreshAnalytics: (date?: string) => {
    const sp = new URLSearchParams(); if (date) sp.set('date', date)
    return apiFetch<{ success: boolean }>(`/analytics/refresh?${sp}`, { method: 'POST' })
  },

  // ── Reservations ────────────────────────────────────
  getReservations: (params?: any) => {
    const sp = new URLSearchParams()
    if (params?.date) sp.set('date', params.date)
    if (params?.status) sp.set('status', params.status)
    if (params?.table_id) sp.set('table_id', params.table_id)
    return apiFetch<any[]>(`/reservations?${sp}`)
  },
  getReservation: (id: string) => apiFetch<any>(`/reservations/${id}`),
  createReservation: (data: any) => apiFetch<any>('/reservations', { method: 'POST', body: JSON.stringify(data) }),
  updateReservationStatus: (id: string, status: string, data?: any) => apiFetch<any>(`/reservations/${id}`, { method: 'PATCH', body: JSON.stringify({ ...data, status }) }),
  deleteReservation: (id: string) => apiFetch<{ message: string }>(`/reservations/${id}`, { method: 'DELETE' }),

  // ── Helpers ─────────────────────────────────────────
  getMode,
  isOnline,
  detectMode,
}

export type ApiOffline = typeof apiOffline
