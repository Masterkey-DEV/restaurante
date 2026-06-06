import type {
  Product, Category, Table, Reservation, InventoryItem, Order, OrderItem,
  AppUser, RestaurantConfig, RecipeIngredient, DashboardData, CashRegisterRecord,
} from '@/lib/types'

export interface ApiListResponse<T> {
  data: T[]
  count: number
  page?: number
  pageSize?: number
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
  initial_amount: number
  total_sales: number
  total_manual_expenses: number
  total_manual_income: number
  expected_cash: number
  counted_cash: number | null
  difference: number | null
  status: string
  opened_at: string
  closed_at: string | null
  observations: string | null
}

export interface Payment {
  id: string
  order_id: string
  type: string
  amount: number
  reference?: string
  user_id: string
  created_at: string
}

export interface Invoice {
  id: string
  order_id: string
  invoice_number: string
  customer_name?: string
  customer_document_type?: string
  customer_document_number?: string
  customer_email?: string
  customer_phone?: string
  customer_address?: string
  subtotal: number
  iva: number
  iva_total: number
  impoconsumo_total: number
  impuesto_bolsas_total: number
  total_neto: number
  total: number
  total_lineas: number
  cufe?: string
  track_id?: string
  resolucion_dian?: string
  fecha_resolucion?: string
  rango_desde?: string
  rango_hasta?: string
  status: string
  created_at: string
}

export interface InventoryMovement {
  id: string
  product_id: string
  type: 'compra' | 'salida' | 'ajuste'
  quantity: number
  observation?: string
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
  entity: string
  entity_id: string
  old_values?: any
  new_values?: any
  ip_address?: string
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
  openRegister: (data: { initial_amount: number; observations?: string }) =>
    request<CashRegister>('/cash-register/open', { method: 'POST', body: JSON.stringify(data) }),
  closeRegister: (id: string, data: { counted_cash: number; observations?: string }) =>
    request<CashRegister>(`/cash-register/close/${id}`, { method: 'POST', body: JSON.stringify(data) }),

  // Reservations
  getReservations: (params?: { date?: string; status?: string; table_id?: string }) => {
    const sp = new URLSearchParams()
    if (params?.date) sp.set('date', params.date)
    if (params?.status) sp.set('status', params.status)
    if (params?.table_id) sp.set('table_id', params.table_id)
    return request<Reservation[]>(`/reservations?${sp}`)
  },
  getReservation: (id: string) => request<Reservation>(`/reservations/${id}`),
  createReservation: (data: {
    table_id: string; customer_name: string; customer_phone?: string;
    reservation_date: string; reservation_time: string; guest_count: number; notes?: string
  }) => request<Reservation>('/reservations', { method: 'POST', body: JSON.stringify(data) }),
  updateReservationStatus: (id: string, status: string, data?: Partial<Reservation>) =>
    request<Reservation>(`/reservations/${id}`, { method: 'PATCH', body: JSON.stringify({ ...data, status }) }),
  deleteReservation: (id: string) =>
    request<{ message: string }>(`/reservations/${id}`, { method: 'DELETE' }),

  // Orders
  mergeTables: (table_ids: string[]) =>
    request<{ order_id: string; table_ids: string[]; table_numbers: number[]; table_map: Record<number, string> }>('/orders/merge-tables', { method: 'POST', body: JSON.stringify({ table_ids }) }),
  splitBill: (data: { order_id: string; groups: { label: string; item_ids: string[]; payments: { type: string; amount: number; reference?: string }[] }[] }) =>
    request<{ groups: string[]; payments: any[] }>('/orders/split-bill', { method: 'POST', body: JSON.stringify(data) }),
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
  addItemsToOrder: (orderId: string, items: { product_id: string; quantity: number; unit_price: number; notes?: string }[]) =>
    request<Order>(`/orders/${orderId}/add-items`, { method: 'POST', body: JSON.stringify({ items }) }),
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
  createPayment: (data: Partial<Payment> & {
    customer_name?: string; customer_document_type?: string; customer_document_number?: string;
    customer_email?: string; customer_phone?: string; customer_address?: string;
  }) =>
    request<Payment>('/payments', { method: 'POST', body: JSON.stringify(data) }),
  createMixedPayment: (data: {
    order_id: string;
    splits: { type: string; amount: number; reference?: string }[];
    customer_name?: string; customer_document_type?: string; customer_document_number?: string;
    customer_email?: string; customer_phone?: string; customer_address?: string;
  }) =>
    request<{ payments: Payment[]; change: number }>('/payments/mixed', { method: 'POST', body: JSON.stringify(data) }),

  // Invoices
  getInvoices: (page = 1) =>
    request<ApiListResponse<Invoice>>(`/invoices?page=${page}`),
  getInvoiceByOrderId: (orderId: string) =>
    request<Invoice | null>(`/invoices?order_id=${orderId}`),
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
  createMovement: (data: { product_id: string; type: string; quantity: number; observation?: string }) =>
    request<InventoryMovement>('/inventory/movement', { method: 'POST', body: JSON.stringify(data) }),
  getMovements: (page = 1) =>
    request<ApiListResponse<InventoryMovement>>(`/inventory/movements?page=${page}`),

  // Suppliers
  getSuppliers: () => request<Supplier[]>('/suppliers'),
  createSupplier: (data: Partial<Supplier>) =>
    request<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: Partial<Supplier>) =>
    request<Supplier>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSupplier: (id: string) =>
    request<{ message: string }>(`/suppliers/${id}`, { method: 'DELETE' }),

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
  getAuditLogs: (page = 1, pageSize = 50, params?: { entity?: string; user_id?: string; from?: string; to?: string }) => {
    const sp = new URLSearchParams()
    sp.set('page', String(page))
    sp.set('pageSize', String(pageSize))
    if (params?.entity) sp.set('entity', params.entity)
    if (params?.user_id) sp.set('user_id', params.user_id)
    if (params?.from) sp.set('from', params.from)
    if (params?.to) sp.set('to', params.to)
    return request<ApiListResponse<AuditLog>>(`/audit?${sp}`)
  },

  // Users
  getUsers: () => request<AppUser[]>('/users'),
  createUser: (data: { email: string; password: string; name: string; role: string }) =>
    request<AppUser>('/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: { name?: string; role?: string; active?: boolean }) =>
    request<AppUser>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Config
  getConfig: () => request<RestaurantConfig>('/config'),
  updateConfig: (data: Partial<RestaurantConfig>) =>
    request<RestaurantConfig>('/config', { method: 'PUT', body: JSON.stringify(data) }),

  // Recipes
  getRecipes: (productId?: string) => {
    const path = productId ? `/recipes/${productId}` : '/recipes'
    return request<RecipeIngredient[]>(path)
  },
  createRecipe: (data: { product_id: string; inventory_id: string; quantity: number; unit_of_measure?: string }) =>
    request<RecipeIngredient>('/recipes', { method: 'POST', body: JSON.stringify(data) }),
  updateRecipe: (id: string, data: Partial<RecipeIngredient>) =>
    request<RecipeIngredient>(`/recipes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteRecipe: (id: string) =>
    request<{ message: string }>(`/recipes/${id}`, { method: 'DELETE' }),

  // Dashboard
  getDashboard: () => request<DashboardData>('/dashboard'),

  // Manual cash register movement (income/expense)
  createRegisterMovement: (data: { type: 'ingreso_manual' | 'egreso_manual'; amount: number; description?: string; cash_register_id?: string }) =>
    request<CashRegisterRecord>('/cash-register/movement', { method: 'POST', body: JSON.stringify(data) }),

  // Cash register history with filters
  getRegisterHistoryFiltered: (params?: { from?: string; to?: string; user_id?: string }) => {
    const sp = new URLSearchParams()
    if (params?.from) sp.set('from', params.from)
    if (params?.to) sp.set('to', params.to)
    if (params?.user_id) sp.set('user_id', params.user_id)
    return request<CashRegisterRecord[]>(`/cash-register/history?${sp}`)
  },
}
