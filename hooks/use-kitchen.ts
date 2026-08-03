'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { apiOffline as api } from '@/lib/api-offline'
import { useInterval } from '@/hooks/use-interval'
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
  createdAt: string
  readyAt?: string
  status: OrderStatus
  notes?: string
  items: {
    id: string
    name?: string
    quantity: number
    notes?: string
    status: string
    completed?: boolean
    principle?: string
    soup?: string
  }[]
}

function formatElapsed(createdAt: string): string {
  const diff = Date.now() - new Date(createdAt).getTime()
  const mins = Math.floor(diff / 60000)
  const secs = Math.floor((diff % 60000) / 1000)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function useKitchen(opts?: { poll?: boolean }) {
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)

  const fetch = useCallback(async (fetchOpts?: { silent?: boolean }) => {
    try {
      if (!fetchOpts?.silent) setLoading(true)
      setError(null)
      const [queue, readyOrders] = await Promise.all([
        api.getKitchenQueue() as Promise<KitchenOrder[]>,
        api.getKitchenReady() as Promise<KitchenOrder[]>,
      ])
      if (!mounted.current) return
      const merged = [...queue, ...readyOrders].map((o) => ({
        ...o,
        createdAt: o.time,
        time: formatElapsed(o.time),
      }))
      setOrders(merged)
    } catch (e: any) {
      if (mounted.current) setError(e.message || 'Error al cargar órdenes')
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    fetch()
    return () => { mounted.current = false }
  }, [fetch])

  const shouldPoll = opts?.poll !== false
  useInterval(() => fetch({ silent: true }), shouldPoll ? 10000 : null)

  const acceptOrder = useCallback(async (id: string) => {
    await api.acceptOrder(id)
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status: 'preparacion' as OrderStatus } : o))
    )
    fetch({ silent: true }).catch(() => {})
  }, [fetch])

  const markReady = useCallback(async (id: string) => {
    await api.markOrderReady(id)
    setOrders((prev) => prev.filter((o) => o.id !== id))
    fetch({ silent: true }).catch(() => {})
  }, [fetch])

  const updateItemStatus = useCallback(async (itemId: string, status: string) => {
    await api.updateItemStatus(itemId, status)
    setOrders((prev) =>
      prev.map((order) => {
        const items = order.items.map((item) =>
          item.id === itemId
            ? { ...item, status, completed: status === 'listo' || status === 'entregado' || status === 'cancelado' }
            : item
        )
        return { ...order, items }
      })
    )
  }, [])

  return { orders, loading, error, refetch: fetch, acceptOrder, markReady, updateItemStatus }
}
