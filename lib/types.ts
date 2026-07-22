export interface Category {
  id: string
  name: string
  description?: string
  active: boolean
}

export interface Product {
  id: string
  code: string
  name: string
  description?: string
  price: number
  category_id: string
  categories: { name: string }
  image_url?: string
  image_path?: string
  iva_percentage: number
  active: boolean
}

export interface Table {
  id: string
  table_number: number
  capacity: number
  status: 'libre' | 'ocupada' | 'reservada' | 'pendiente_pago' | 'en_limpieza' | 'fuera_servicio'
  active: boolean
}

export interface InventoryItem {
  id: string
  product_id: string
  stock_current: number
  stock_minimum: number
  cost: number
  unit_of_measure: string
  supplier_id?: string
  consumed?: number
  products: { name: string; code: string }
  suppliers?: { name: string }
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string
  quantity: number
  unit_price: number
  discount: number
  notes?: string
  status: 'pendiente' | 'en_preparacion' | 'listo' | 'entregado' | 'cancelado'
  products: { name: string }
}

export interface Reservation {
  id: string
  table_id: string
  customer_name: string
  customer_phone?: string
  reservation_date: string
  reservation_time: string
  guest_count: number
  status: 'Pendiente' | 'Confirmada' | 'Cancelada' | 'Completada'
  notes?: string
  created_by?: string
  created_at: string
  tables?: { table_number: number; capacity: number }
}

export interface OrderTable {
  id: string
  order_id: string
  table_id: string
  tables?: { table_number: number }
}

export interface Order {
  id: string
  table_id?: string
  table_ids?: string[]
  user_id: string
  status: string
  subtotal: number
  discount: number
  iva: number
  delivery_fee?: number
  container_fee?: number
  total: number
  notes?: string
  items?: { product_id: string; quantity: number; unit_price: number; notes?: string; discount?: number }[]
  tables?: { table_number: number }
  order_tables?: OrderTable[]
  order_items: OrderItem[]
  created_at: string
}

export type OrderStatus = 'pendiente' | 'preparacion' | 'listo'

export const STATUS_MAP: Record<string, OrderStatus> = {
  EN_COLA_COCINA: 'pendiente',
  EN_PREPARACION: 'preparacion',
  LISTO: 'listo',
}

export const STATUS_REVERSE: Record<OrderStatus, string> = {
  pendiente: 'EN_COLA_COCINA',
  preparacion: 'EN_PREPARACION',
  listo: 'LISTO',
}

export interface AppUser {
  id: string
  email: string
  name: string
  role: 'gerente' | 'cajero' | 'cocinero'
  active: boolean
  created_at: string
}

export interface RestaurantConfig {
  id?: string
  business_name: string
  nit: string
  address: string
  phone: string
  iva_percentage: number
  include_iva: boolean
  suggested_tip: number
  invoice_prefix: string
  logo_path?: string
  kitchen_printer_ip?: string | null
  kitchen_printer_port?: number | null
  principio_options?: string | null
  sopa_options?: string | null
}

export interface RecipeIngredient {
  id: string
  product_id: string
  inventory_id: string
  quantity: number
  unit_of_measure: string
  products?: { name: string; code: string }
  inventory?: { id: string; stock_current: number; unit_of_measure: string; products?: { name: string } }
}

export interface AnalyticsDailySummary {
  id: string
  summary_date: string
  total_sales: number
  total_orders: number
  avg_ticket: number
  total_iva: number
  total_discount: number
  cash_orders: number
  card_orders: number
  transfer_orders: number
  other_payment_orders: number
  cash_total: number
  card_total: number
  transfer_total: number
  other_payment_total: number
  total_expenses: number
  total_manual_income: number
  peak_hour: number | null
  peak_hour_sales: number
  active_cash_registers: number
  closed_cash_registers: number
  total_counted_cash: number
  total_expected_cash: number
  cash_difference: number
}

export interface DashboardTrend {
  current: number
  previous: number
  change_pct: number
  direction: 'up' | 'down' | 'flat'
}

export interface DashboardData {
  id?: string
  totalSales: number
  orderCount: number
  tiqueteraOrders: number
  tiqueteraTotal: number
  costOfSales: number
  totalExpenses: number
  totalManualIncome: number
  freeTables: number
  occupiedTables: number
  totalTables: number
  lowStock: any[]
  pendingInvoices: any[]
  from: string
  to: string
  trends?: {
    sales: DashboardTrend
    orders: DashboardTrend
    expenses: DashboardTrend
    avgTicket: DashboardTrend
  }
  paymentBreakdown?: {
    cash: number
    card: number
    transfer: number
    other: number
    tiquetera: number
    total: number
  }
  dailySummary?: AnalyticsDailySummary
  previousDailySummary?: AnalyticsDailySummary
  openRegisters?: number
  openRegistersStale?: number
}

export interface CachedDashboard extends DashboardData {
  id: string
}

export interface CachedReport {
  id: string
  data: any
  cachedAt: string
}

export interface CashRegisterRecord {
  id: string
  user_id: string
  opened_at: string
  closed_at: string | null
  initial_amount: number
  total_sales: number
  total_manual_expenses: number
  total_manual_income: number
  expected_cash: number
  counted_cash: number | null
  difference: number | null
  observations: string | null
  status: string
  created_at: string
}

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

export interface TiqueteraUser {
  id: string
  name: string
  document?: string
  monthly_fee: number
  meals_total: number
  meals_used: number
  meal_max_price: number
  start_date?: string
  end_date?: string
  active: boolean
  notes?: string
  created_at: string
}

export interface TiqueteraUsage {
  id: string
  tiquetera_user_id: string
  order_id?: string
  meal_date: string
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
  discount: number
  delivery_fee: number
  container_fee: number
  total: number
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
  tiqueteraCount: number
  tiqueteraTotal: number
}

export interface CashierReportItem {
  user_id: string
  name: string
  total: number
  count: number
  opening_amount?: number
}

export interface CashierReport {
  cashiers: CashierReportItem[]
  from: string
  to: string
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
