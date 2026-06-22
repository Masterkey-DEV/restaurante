'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'
import type { Category, Product } from '@/lib/types'

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      const [prodRes, catRes] = await Promise.all([
        apiOffline.getProducts({ active: true }),
        apiOffline.getCategories(),
      ])
      setProducts(prodRes.data)
      setCategories(catRes.data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  return { products, categories, loading, error, refetch: fetch }
}
