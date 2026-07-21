'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'
import type { CashierReport, SalesReport, DashboardData } from '@/lib/types'

export function useReports(from?: string, to?: string) {
  const [sales, setSales] = useState<SalesReport | null>(null)
  const [cashierReport, setCashierReport] = useState<CashierReport | null>(null)
  const [topProducts, setTopProducts] = useState<any[]>([])
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      // Pass empty strings so the backend uses the cash register session start
      // instead of calendar midnight. Only pass explicit dates for historical reports.
      const [salesData, topData, cashierData, dashboardData] = await Promise.all([
        apiOffline.getSalesReport(from, to),
        apiOffline.getTopProducts(from, to),
        apiOffline.getSalesByCashier(from, to),
        apiOffline.getDashboardAnalytics(from || '', to || ''),
      ])
      setSales(salesData)
      setCashierReport(cashierData)
      setTopProducts(topData.top || [])
      setDashboard(dashboardData)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => { fetch() }, [fetch])

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value)

  return { sales, cashierReport, topProducts, dashboard, loading, error, refetch: fetch, formatCurrency }
}
