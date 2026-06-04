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

export interface Order {
  id: string
  table_id?: string
  user_id: string
  status: string
  subtotal: number
  discount: number
  iva: number
  total: number
  notes?: string
  tables?: { table_number: number }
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
