'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'
import type { Table } from '@/lib/types'

export type TableStatus = 'libre' | 'ocupada' | 'reservada' | 'pendiente_pago' | 'en_limpieza' | 'fuera_servicio'

export interface DisplayTable {
  id: string
  number: number
  capacity: number
  status: TableStatus
}

export function useTables() {
  const [tables, setTables] = useState<DisplayTable[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const res = await apiOffline.getTables()
      const mapped: DisplayTable[] = res.data.map((t: Table) => ({
        id: t.id,
        number: t.table_number,
        capacity: t.capacity,
        status: t.status as DisplayTable['status'],
      }))
      setTables(mapped)
    } catch (e: any) {
      setError(e.message || 'Error al cargar mesas')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  return { tables, loading, error, refetch: fetch }
}
