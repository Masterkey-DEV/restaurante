'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline as api } from '@/lib/api-offline'
import type { OrderStatus } from '@/lib/types'

export interface KitchenOrder {
  id: string
  orderNumber: string
  tableNumber?: number
  tableNumbers?: number[]
  tableLabel: string
  type: 'mesa' | 'para_llevar'
  waiter: string
  time: string
  status: OrderStatus
  notes?: string
  items: {
    id: string
    name?: string
    quantity: number
    notes?: string
    status: string
    completed?: boolean
  }[]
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
      const [queue, readyOrders] = await Promise.all([
        api.getKitchenQueue() as Promise<KitchenOrder[]>,
        api.getKitchenReady() as Promise<KitchenOrder[]>,
      ])
      const merged = [...queue, ...readyOrders].map((o) => ({
        ...o,
        time: formatElapsed(o.time),
      }))
      setOrders(merged)
    } catch (e: any) {
      setError(e.message || 'Error al cargar órdenes')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetch()
    const interval = setInterval(fetch, 30000)
    return () => clearInterval(interval)
  }, [fetch])

  const acceptOrder = useCallback(async (id: string) => {
    await api.acceptOrder(id)
    await fetch()
  }, [fetch])

  const markReady = useCallback(async (id: string) => {
    await api.markOrderReady(id)
    await fetch()
  }, [fetch])

  const updateItemStatus = useCallback(async (itemId: string, status: string) => {
    await api.updateItemStatus(itemId, status)
    setOrders((prev) =>
      prev.map((order) => ({
        ...order,
        items: order.items.map((item) =>
          item.id === itemId
            ? { ...item, status, completed: status === 'listo' || status === 'entregado' || status === 'cancelado' }
            : item
        ),
      }))
    )
  }, [])

  return { orders, loading, error, refetch: fetch, acceptOrder, markReady, updateItemStatus }
}
