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
  suggested_tip: number
  invoice_prefix: string
  resolution_number: string
  resolution_start: string
  resolution_end: string
  resolution_date: string | null
  technical_key: string
  cufe_test_mode: boolean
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

export interface AnalyticsHourlySales {
  id: string
  hour: number
  sales_date: string
  total: number
  order_count: number
  avg_ticket: number
}

export interface DashboardTrend {
  current: number
  previous: number
  change_pct: number
  direction: 'up' | 'down' | 'flat'
}

export interface DashboardData {
  totalSales: number
  orderCount: number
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
  }
  hourlySales?: AnalyticsHourlySales[]
  dailySummary?: AnalyticsDailySummary
  previousDailySummary?: AnalyticsDailySummary
  openRegisters?: number
  openRegistersStale?: number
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
