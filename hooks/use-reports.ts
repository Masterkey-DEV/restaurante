'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'

interface SalesReport {
  orders: any[]
  total: number
  count: number
}

export function useReports() {
  const [sales, setSales] = useState<SalesReport | null>(null)
  const [topProducts, setTopProducts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const from = today.toISOString()
      const to = new Date().toISOString()

      const [salesData, topData] = await Promise.all([
        apiOffline.getSalesReport(from, to),
        apiOffline.getTopProducts(from, to),
      ])
      setSales(salesData)
      setTopProducts(topData.top || [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value)

  return { sales, topProducts, loading, error, refetch: fetch, formatCurrency }
}
