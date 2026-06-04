import type {
  Product, Category, Table, InventoryItem, Order, OrderItem,
} from '@/lib/types'

export interface ApiListResponse<T> {
  data: T[]
  count: number
}

export interface UserProfile {
  id: string
  email: string
  name: string
  role: string
}

export interface AuthResponse {
  accessToken: string
  user: UserProfile
}

export interface CashRegister {
  id: string
  user_id: string
  opening_balance: number
  closing_balance?: number
  status: 'abierta' | 'cerrada'
  opened_at: string
  closed_at?: string
}

export interface Payment {
  id: string
  order_id: string
  amount: number
  method: string
  status: string
  created_at: string
}

export interface Invoice {
  id: string
  order_id: string
  invoice_number: string
  subtotal: number
  iva: number
  total: number
  status: string
  created_at: string
}

export interface InventoryMovement {
  id: string
  product_id: string
  type: 'entrada' | 'salida' | 'ajuste'
  quantity: number
  notes?: string
  created_at: string
}

export interface Supplier {
  id: string
  name: string
  contact_name?: string
  phone?: string
  email?: string
  active: boolean
}

export interface SalesReport {
  orders: Order[]
  total: number
  count: number
}

export interface TopProductsReport {
  product_id: string
  name: string
  quantity: number
  total: number
}

export interface Notification {
  id: string
  type: string
  title: string
  message: string
  read: boolean
  created_at: string
}

export interface AuditLog {
  id: string
  user_id: string
  action: string
  table_name: string
  record_id: string
  old_data?: any
  new_data?: any
  created_at: string
}

export interface KitchenOrderItem {
  id: string
  name: string
  quantity: number
  notes?: string
  completed: boolean
}

export interface KitchenOrder {
  id: string
  orderNumber: string
  tableNumber: number | null
  waiter: string
  time: string
  status: 'pendiente' | 'preparacion' | 'listo'
  items: KitchenOrderItem[]
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://n89dh6y6.functions.insforge.app/api'

async function request<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> || {}),
  }

  const res = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Error de conexión' }))
    throw new Error(err.error || `HTTP ${res.status}`)
  }

  const contentType = res.headers.get('content-type')
  if (contentType?.includes('application/json')) return res.json()
  return res.text() as unknown as T
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<AuthResponse>(
      '/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }
    ),
  me: () => request<UserProfile>('/auth/me'),

  // Categories
  getCategories: (page = 1) =>
    request<ApiListResponse<Category>>(`/categories?page=${page}`),
  getCategory: (id: string) => request<Category>(`/categories/${id}`),
  createCategory: (data: Partial<Category>) =>
    request<Category>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: Partial<Category>) =>
    request<Category>(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (id: string) =>
    request<{ message: string }>(`/categories/${id}`, { method: 'DELETE' }),

  // Products
  getProducts: (params?: { page?: number; category_id?: string; active?: boolean; search?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.category_id) sp.set('category_id', params.category_id)
    if (params?.active !== undefined) sp.set('active', String(params.active))
    if (params?.search) sp.set('search', params.search)
    return request<ApiListResponse<Product>>(`/products?${sp}`)
  },
  getProduct: (id: string) => request<Product>(`/products/${id}`),
  createProduct: (data: Partial<Product>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: Partial<Product>) =>
    request<Product>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteProduct: (id: string) =>
    request<{ message: string }>(`/products/${id}`, { method: 'DELETE' }),

  // Tables
  getTables: (page = 1) =>
    request<ApiListResponse<Table>>(`/tables?page=${page}`),
  getTable: (id: string) => request<Table>(`/tables/${id}`),
  createTable: (data: Partial<Table>) =>
    request<Table>('/tables', { method: 'POST', body: JSON.stringify(data) }),
  updateTable: (id: string, data: Partial<Table>) =>
    request<Table>(`/tables/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateTableStatus: (id: string, status: string) =>
    request<Table>(`/tables/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTable: (id: string) =>
    request<{ message: string }>(`/tables/${id}`, { method: 'DELETE' }),

  // Cash register
  getCurrentRegister: () => request<CashRegister | null>('/cash-register/current'),
  getRegisterHistory: () => request<CashRegister[]>('/cash-register/history'),
  openRegister: (data: { opening_balance: number }) =>
    request<CashRegister>('/cash-register/open', { method: 'POST', body: JSON.stringify(data) }),
  closeRegister: (id: string, data: { closing_balance: number }) =>
    request<CashRegister>(`/cash-register/close/${id}`, { method: 'POST', body: JSON.stringify(data) }),

  // Orders
  getOrders: (params?: { page?: number; status?: string; table_id?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.status) sp.set('status', params.status)
    if (params?.table_id) sp.set('table_id', params.table_id)
    return request<ApiListResponse<Order>>(`/orders?${sp}`)
  },
  getOrder: (id: string) => request<Order>(`/orders/${id}`),
  createOrder: (data: Partial<Order>) =>
    request<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrderStatus: (id: string, status: string) =>
    request<Order>(`/orders/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // Kitchen
  getKitchenQueue: () => request<KitchenOrder[]>('/kitchen/queue'),
  getKitchenReady: () => request<KitchenOrder[]>('/kitchen/ready'),
  acceptOrder: (id: string) =>
    request<KitchenOrder>(`/kitchen/accept/${id}`, { method: 'POST' }),
  markOrderReady: (id: string) =>
    request<KitchenOrder>(`/kitchen/mark-ready/${id}`, { method: 'POST' }),
  updateItemStatus: (id: string, status: string) =>
    request<OrderItem>(`/kitchen/item-status/${id}`, { method: 'POST', body: JSON.stringify({ status }) }),

  // Payments
  getOrderPayments: (orderId: string) => request<Payment[]>(`/payments/order/${orderId}`),
  createPayment: (data: Partial<Payment>) =>
    request<Payment>('/payments', { method: 'POST', body: JSON.stringify(data) }),

  // Invoices
  getInvoices: (page = 1) =>
    request<ApiListResponse<Invoice>>(`/invoices?page=${page}`),
  getInvoice: (id: string) => request<Invoice>(`/invoices/${id}`),
  createInvoice: (data: Partial<Invoice>) =>
    request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(data) }),
  createCreditNote: (data: any) =>
    request<Invoice>('/invoices/credit-note', { method: 'POST', body: JSON.stringify(data) }),
  resendInvoiceEmail: (id: string) =>
    request<{ message: string }>(`/invoices/resend-email/${id}`, { method: 'POST' }),

  // Inventory
  getInventory: () => request<InventoryItem[]>('/inventory'),
  getLowStock: () => request<InventoryItem[]>('/inventory/low-stock'),
  updateInventory: (id: string, data: Partial<InventoryItem>) =>
    request<InventoryItem>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  createMovement: (data: Partial<InventoryMovement>) =>
    request<InventoryMovement>('/inventory/movement', { method: 'POST', body: JSON.stringify(data) }),
  getMovements: (page = 1) =>
    request<ApiListResponse<InventoryMovement>>(`/inventory/movements?page=${page}`),

  // Suppliers
  getSuppliers: () => request<Supplier[]>('/suppliers'),
  createSupplier: (data: Partial<Supplier>) =>
    request<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: Partial<Supplier>) =>
    request<Supplier>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Reports
  getSalesReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<SalesReport>(`/reports/sales?${sp}`)
  },
  getSalesByCashier: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<any>(`/reports/by-cashier?${sp}`)
  },
  getTopProducts: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<{ top: TopProductsReport[]; bottom: TopProductsReport[] }>(`/reports/top-products?${sp}`)
  },
  getProfitReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<any>(`/reports/profit?${sp}`)
  },
  getReportCsv: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<string>(`/reports/export/csv?${sp}`)
  },

  // Notifications
  getNotifications: () => request<Notification[]>('/notifications'),
  getUnreadNotifications: () => request<ApiListResponse<Notification>>('/notifications/unread'),
  markNotificationRead: (id: string) =>
    request<Notification>(`/notifications/read/${id}`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ message: string }>('/notifications/read-all', { method: 'PATCH' }),

  // Audit
  getAuditLogs: (page = 1, pageSize = 50) =>
    request<ApiListResponse<AuditLog>>(`/audit?page=${page}&pageSize=${pageSize}`),
}
