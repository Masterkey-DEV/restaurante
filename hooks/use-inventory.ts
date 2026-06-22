'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'
import type { InventoryItem } from '@/lib/types'

export function useInventory() {
  const [items, setItems] = useState<InventoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      const data = await apiOffline.getInventory()
      setItems(data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  const updateItem = useCallback(async (id: string, data: any) => {
    const updated = await apiOffline.updateInventory(id, data)
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...updated } : i)))
    return updated
  }, [])

  return { items, loading, error, refetch: fetch, updateItem }
}
