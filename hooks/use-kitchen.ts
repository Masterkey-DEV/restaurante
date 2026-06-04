'use client'

import { useState, useEffect, useCallback } from 'react'
import { api } from '@/lib/api'
import type { Order, OrderStatus } from '@/lib/types'
import { STATUS_MAP } from '@/lib/types'

export interface KitchenOrder {
  id: string
  orderNumber: string
  tableNumber?: number
  type: 'mesa' | 'para_llevar'
  waiter: string
  time: string
  status: OrderStatus
  items: { name: string; quantity: number; notes?: string; completed?: boolean }[]
}

function orderToKitchen(raw: Order): KitchenOrder {
  return {
    id: raw.id,
    orderNumber: `#${raw.id.slice(0, 6).toUpperCase()}`,
    tableNumber: raw.tables?.table_number,
    type: raw.table_id ? 'mesa' : 'para_llevar',
    waiter: raw.user_id?.slice(0, 8) || '—',
    time: formatElapsed(raw.created_at),
    status: STATUS_MAP[raw.status] || 'pendiente',
    items: (raw.order_items || []).map((oi) => ({
      name: oi.products?.name || 'Producto',
      quantity: oi.quantity,
      notes: oi.notes,
      completed: oi.status === 'listo' || oi.status === 'entregado',
    })),
  }
}

function formatElapsed(createdAt: string): string {
  const diff = Date.now() - new Date(createdAt).getTime()
  const mins = Math.floor(diff / 60000)
  const secs = Math.floor((diff % 60000) / 1000)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function useKitchen() {
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const queue = await api.getKitchenQueue()
      const readyOrders = await api.getKitchenReady()
      const raw = [...queue, ...readyOrders]
      setOrders(raw.map(orderToKitchen))
    } catch (e: any) {
      setError(e.message || 'Error al cargar órdenes')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetch()
    const interval = setInterval(fetch, 15000)
    return () => clearInterval(interval)
  }, [fetch])

  const acceptOrder = useCallback(async (id: string) => {
    await api.acceptOrder(id)
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status: 'preparacion' as OrderStatus, time: '00:00' } : o))
    )
  }, [])

  const markReady = useCallback(async (id: string) => {
    await api.markOrderReady(id)
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status: 'listo' as OrderStatus } : o))
    )
  }, [])

  return { orders, loading, error, refetch: fetch, acceptOrder, markReady }
}
