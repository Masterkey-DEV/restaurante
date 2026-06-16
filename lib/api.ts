import type {
  Product, Category, Table, Reservation, InventoryItem, Order, OrderItem,
  AppUser, RestaurantConfig, RecipeIngredient, DashboardData, CashRegisterRecord,
  AnalyticsDailySummary, AnalyticsHourlySales,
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
  mensaje_dian?: string
  resolucion_dian?: string
  fecha_resolucion?: string
  rango_desde?: string
  rango_hasta?: string
  status: string
  external_status?: string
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
    let errMsg = 'Error de conexión'
    try {
      const err = await res.json()
      console.error(`[API] ${path} → ${res.status}:`, err)
      errMsg = String(err?.error || err?.message || `HTTP ${res.status}`)
    } catch {
      console.error(`[API] ${path} → ${res.status} (non-JSON response)`)
      errMsg = `Error del servidor (HTTP ${res.status})`
    }
    throw new Error(errMsg)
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
    request<{ success: boolean }>(`/categories/${id}`, { method: 'DELETE' }),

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
  getRegisterDebug: () => request<any>('/cash-register/debug'),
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
  getKitchenQueue: () => request<any[]>('/kitchen/queue'),
  getKitchenReady: () => request<any[]>('/kitchen/ready'),
  acceptOrder: (id: string) =>
    request<any>(`/kitchen/accept/${id}`, { method: 'POST' }),
  markOrderReady: (id: string) =>
    request<any>(`/kitchen/mark-ready/${id}`, { method: 'POST' }),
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
    dian_result?: any;
  }) =>
    request<{ payments: Payment[]; change: number }>('/payments/mixed', { method: 'POST', body: JSON.stringify(data) }),

  // Invoices
  getInvoices: (params?: { page?: number; pageSize?: number; sort_by?: string; sort_order?: string; status?: string; search?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize))
    if (params?.sort_by) sp.set('sort_by', params.sort_by)
    if (params?.sort_order) sp.set('sort_order', params.sort_order)
    if (params?.status) sp.set('status', params.status)
    if (params?.search) sp.set('search', params.search)
    return request<ApiListResponse<Invoice>>(`/invoices?${sp}`)
  },
  getInvoiceByOrderId: (orderId: string) =>
    request<Invoice | null>(`/invoices?order_id=${orderId}`),
  getInvoice: (id: string) => request<Invoice>(`/invoices/${id}`),
  createInvoice: (data: Partial<Invoice>) =>
    request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(data) }),
  createCreditNote: (data: any) =>
    request<any>('/invoices/credit-note', { method: 'POST', body: JSON.stringify(data) }),
  resendInvoiceEmail: (id: string) =>
    request<{ message: string }>(`/invoices/resend-email/${id}`, { method: 'POST' }),
  sendInvoiceToDian: (id: string) =>
    request<Invoice>(`/invoices/send-to-dian/${id}`, { method: 'POST' }),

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
    return request<{ top: [string, { name: string; quantity: number }][]; bottom: [string, { name: string; quantity: number }][] }>(`/reports/top-products?${sp}`)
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
  updateUser: (id: string, data: { name?: string; role?: string; active?: boolean; password?: string }) =>
    request<AppUser & { passwordChanged?: boolean; success: boolean }>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteUser: (id: string) =>
    request<{ success: boolean }>(`/users/${id}`, { method: 'DELETE' }),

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
    request<any>('/cash-register/movement', { method: 'POST', body: JSON.stringify(data) }),

  // Cash register history with filters
  getRegisterHistoryFiltered: (params?: { from?: string; to?: string; user_id?: string }) => {
    const sp = new URLSearchParams()
    if (params?.from) sp.set('from', params.from)
    if (params?.to) sp.set('to', params.to)
    if (params?.user_id) sp.set('user_id', params.user_id)
    return request<CashRegisterRecord[]>(`/cash-register/history?${sp}`)
  },
  getRegisterHistoryDetail: (id: string) =>
    request<any>('/cash-register/' + id + '/detail'),

  // Auto-close stale registers
  autoCloseRegisters: () =>
    request<{ closed: string[]; message: string }>('/cash-register/auto-close', { method: 'POST' }),

  // Analytics
  getAnalyticsDailySummary: (date?: string) => {
    const sp = new URLSearchParams()
    if (date) sp.set('date', date)
    return request<AnalyticsDailySummary>(`/analytics/daily?${sp}`)
  },
  getAnalyticsRange: (from: string, to: string) =>
    request<AnalyticsDailySummary[]>(`/analytics/range?from=${from}&to=${to}`),
  getAnalyticsHourly: (date?: string) => {
    const sp = new URLSearchParams()
    if (date) sp.set('date', date)
    return request<AnalyticsHourlySales[]>(`/analytics/hourly?${sp}`)
  },
  refreshAnalytics: (date?: string) => {
    const sp = new URLSearchParams()
    if (date) sp.set('date', date)
    return request<{ success: boolean }>(`/analytics/refresh?${sp}`, { method: 'POST' })
  },
  getDashboardAnalytics: (date?: string) => {
    const sp = new URLSearchParams()
    if (date) sp.set('date', date)
    return request<DashboardData>(`/dashboard?${sp}`)
  },
}

interface FacturaElectronicaItem {
  descripcion: string
  cantidad: number
  precio_unitario: number
  unidad?: string
  impuesto?: { codigo?: string; porcentaje?: number }
}

interface FacturaElectronicaReceptor {
  tipo_documento?: string
  numero_documento: string
  nombre: string
  correo?: string
  direccion?: string
  ciudad?: string
  departamento_codigo?: string
}

interface FacturaElectronicaRequest {
  receptor: FacturaElectronicaReceptor
  items: FacturaElectronicaItem[]
  forma_pago?: string
  medio_pago?: string
  nota?: string
}

interface FacturaElectronicaResponse {
  numero_factura: string
  cufe: string
  track_id?: string
  fecha_emision: string
  estado_dian: string
  mensaje_dian: string
  totales: { subtotal: string; total_iva: string; total_a_pagar: string; moneda: string }
  xml_bytes: number
}

const FACTURAS_URL = process.env.NEXT_PUBLIC_FACTURAS_API_URL || 'http://localhost:8000'

async function facturasRequest<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  }
  const res = await fetch(`${FACTURAS_URL}${path}`, { ...options, headers })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error de conexión con el servicio de facturación' }))
    throw new Error(err.detail || `Error ${res.status}`)
  }
  return res.json()
}

export const facturasApi = {
  emitirFactura: (data: FacturaElectronicaRequest) =>
    facturasRequest<FacturaElectronicaResponse>('/facturas', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  consultarFactura: (numeroFactura: string) =>
    facturasRequest<Record<string, any>>(`/facturas/${numeroFactura}`),

  listarFacturas: (limit = 50, offset = 0) =>
    facturasRequest<Record<string, any>[]>(`/facturas?limit=${limit}&offset=${offset}`),

  descargarPdf: async (numeroFactura: string) => {
    const url = `${FACTURAS_URL}/facturas/${numeroFactura}/pdf`
    const res = await fetch(url)
    if (!res.ok) throw new Error('Error al descargar PDF')
    return res.blob()
  },

  descargarXml: async (numeroFactura: string) => {
    const url = `${FACTURAS_URL}/facturas/${numeroFactura}/xml`
    const res = await fetch(url)
    if (!res.ok) throw new Error('Error al descargar XML')
    return res.blob()
  },

  obtenerEmpresa: () =>
    facturasRequest<Record<string, any>>('/empresa'),

  health: () => facturasRequest<Record<string, any>>('/health'),
}

export type { FacturaElectronicaItem, FacturaElectronicaReceptor, FacturaElectronicaRequest, FacturaElectronicaResponse }
