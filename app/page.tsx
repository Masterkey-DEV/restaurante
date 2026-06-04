'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth-provider'

export default function Home() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (loading) return
    if (!user) { router.replace('/login'); return }
    if (user.role === 'gerente') router.replace('/gerente')
    else if (user.role === 'cocinero') router.replace('/cocina')
    else router.replace('/cajero')
  }, [user, loading, router])

  return null
}
