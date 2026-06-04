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
    request<{ accessToken: string; user: { id: string; email: string; name: string; role: string } }>(
      '/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }
    ),
  me: () => request<{ id: string; email: string; name: string; role: string }>('/auth/me'),

  // Categories
  getCategories: (page = 1) =>
    request<{ data: any[]; count: number }>(`/categories?page=${page}`),
  getCategory: (id: string) => request<any>(`/categories/${id}`),
  createCategory: (data: any) =>
    request<any>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: any) =>
    request<any>(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (id: string) =>
    request<any>(`/categories/${id}`, { method: 'DELETE' }),

  // Products
  getProducts: (params?: { page?: number; category_id?: string; active?: boolean; search?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.category_id) sp.set('category_id', params.category_id)
    if (params?.active !== undefined) sp.set('active', String(params.active))
    if (params?.search) sp.set('search', params.search)
    return request<{ data: any[]; count: number }>(`/products?${sp}`)
  },
  getProduct: (id: string) => request<any>(`/products/${id}`),
  createProduct: (data: any) =>
    request<any>('/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: any) =>
    request<any>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteProduct: (id: string) =>
    request<any>(`/products/${id}`, { method: 'DELETE' }),

  // Tables
  getTables: (page = 1) =>
    request<{ data: any[]; count: number }>(`/tables?page=${page}`),
  getTable: (id: string) => request<any>(`/tables/${id}`),
  createTable: (data: any) =>
    request<any>('/tables', { method: 'POST', body: JSON.stringify(data) }),
  updateTable: (id: string, data: any) =>
    request<any>(`/tables/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateTableStatus: (id: string, status: string) =>
    request<any>(`/tables/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTable: (id: string) =>
    request<any>(`/tables/${id}`, { method: 'DELETE' }),

  // Cash register
  getCurrentRegister: () => request<any>('/cash-register/current'),
  getRegisterHistory: () => request<any>('/cash-register/history'),
  openRegister: (data: any) =>
    request<any>('/cash-register/open', { method: 'POST', body: JSON.stringify(data) }),
  closeRegister: (id: string, data: any) =>
    request<any>(`/cash-register/close/${id}`, { method: 'POST', body: JSON.stringify(data) }),

  // Orders
  getOrders: (params?: { page?: number; status?: string; table_id?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.status) sp.set('status', params.status)
    if (params?.table_id) sp.set('table_id', params.table_id)
    return request<{ data: any[]; count: number }>(`/orders?${sp}`)
  },
  getOrder: (id: string) => request<any>(`/orders/${id}`),
  createOrder: (data: any) =>
    request<any>('/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrderStatus: (id: string, status: string) =>
    request<any>(`/orders/status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // Kitchen
  getKitchenQueue: () => request<any[]>('/kitchen/queue'),
  getKitchenReady: () => request<any[]>('/kitchen/ready'),
  acceptOrder: (id: string) =>
    request<any>(`/kitchen/accept/${id}`, { method: 'PATCH' }),
  markOrderReady: (id: string) =>
    request<any>(`/kitchen/mark-ready/${id}`, { method: 'PATCH' }),
  updateItemStatus: (id: string, status: string) =>
    request<any>(`/kitchen/item-status/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // Payments
  getOrderPayments: (orderId: string) => request<any[]>(`/payments/order/${orderId}`),
  createPayment: (data: any) =>
    request<any>('/payments', { method: 'POST', body: JSON.stringify(data) }),

  // Invoices
  getInvoices: (page = 1) =>
    request<{ data: any[]; count: number }>(`/invoices?page=${page}`),
  getInvoice: (id: string) => request<any>(`/invoices/${id}`),
  createInvoice: (data: any) =>
    request<any>('/invoices', { method: 'POST', body: JSON.stringify(data) }),
  createCreditNote: (data: any) =>
    request<any>('/invoices/credit-note', { method: 'POST', body: JSON.stringify(data) }),
  resendInvoiceEmail: (id: string) =>
    request<any>(`/invoices/resend-email/${id}`, { method: 'POST' }),

  // Inventory
  getInventory: () => request<any[]>('/inventory'),
  getLowStock: () => request<any[]>('/inventory/low-stock'),
  updateInventory: (id: string, data: any) =>
    request<any>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  createMovement: (data: any) =>
    request<any>('/inventory/movement', { method: 'POST', body: JSON.stringify(data) }),
  getMovements: (page = 1) =>
    request<{ data: any[]; count: number }>(`/inventory/movements?page=${page}`),

  // Suppliers
  getSuppliers: () => request<any[]>('/suppliers'),
  createSupplier: (data: any) =>
    request<any>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: any) =>
    request<any>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Reports
  getSalesReport: (from?: string, to?: string) => {
    const sp = new URLSearchParams()
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    return request<{ orders: any[]; total: number; count: number }>(`/reports/sales?${sp}`)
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
    return request<{ top: any[]; bottom: any[] }>(`/reports/top-products?${sp}`)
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
  getNotifications: () => request<any[]>('/notifications'),
  getUnreadNotifications: () => request<{ data: any[]; count: number }>('/notifications/unread'),
  markNotificationRead: (id: string) =>
    request<any>(`/notifications/read/${id}`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<any>('/notifications/read-all', { method: 'PATCH' }),

  // Audit
  getAuditLogs: (page = 1, pageSize = 50) =>
    request<{ data: any[]; count: number }>(`/audit?page=${page}&pageSize=${pageSize}`),
}
