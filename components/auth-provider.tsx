'use client'

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { apiOffline } from '@/lib/api-offline'
import { getDB } from '@/lib/db'
import { getNetworkState } from '@/lib/network'
import { processSyncQueue } from '@/lib/sync'

interface User {
  id: string
  email: string
  name: string
  role: string
}

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  logout: () => void
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => ({ id: '', email: '', name: '', role: '' }),
  logout: () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('accessToken')
    if (token) {
      apiOffline.me()
        .then(setUser)
        .catch(async () => {
          try {
            const db = getDB()
            const cached = await db.session.toCollection().first()
            if (cached) {
              setUser(cached.user as any)
              localStorage.setItem('accessToken', cached.token)
            } else {
              localStorage.removeItem('accessToken')
            }
          } catch {
            localStorage.removeItem('accessToken')
          }
        })
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  // Al iniciar sesión o restaurar sesión, intentar vaciar la cola offline si estamos conectados.
  useEffect(() => {
    if (!loading && user && getNetworkState().mode === 'local') {
      processSyncQueue().catch(() => {})
    }
  }, [loading, user])

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiOffline.login(email, password)
    localStorage.setItem('accessToken', res.accessToken)
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('accessToken')
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
