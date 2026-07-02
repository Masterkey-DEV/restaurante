'use client'

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react'
import { apiOffline } from '@/lib/api-offline'
import { getDB, type SyncQueueItem } from '@/lib/db'
import { getNetworkState } from '@/lib/network'
import { processSyncQueue, getFailedSyncItems, clearFailedSyncItems } from '@/lib/sync'
import { SyncErrorDialog } from '@/components/sync-error-dialog'
import { toast } from 'sonner'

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

const AUTH_USER_KEY = 'restopro_user'

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => ({ id: '', email: '', name: '', role: '' }),
  logout: () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncDialogOpen, setSyncDialogOpen] = useState(false)
  const [failedItems, setFailedItems] = useState<SyncQueueItem[]>([])

  const runLoginSync = useCallback(async () => {
    if (getNetworkState().mode !== 'local') {
      const failed = await getFailedSyncItems()
      if (failed.length > 0) {
        setFailedItems(failed)
        setSyncDialogOpen(true)
      }
      return
    }

    await processSyncQueue().catch(() => {})
    const failed = await getFailedSyncItems()

    if (failed.length > 0) {
      setFailedItems(failed)
      setSyncDialogOpen(true)
    } else {
      setSyncDialogOpen(false)
      setFailedItems([])
    }
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('accessToken')
    // Optimistic: show cached user immediately to avoid navbar layout shift
    const cachedUser = localStorage.getItem(AUTH_USER_KEY)
    if (cachedUser) {
      try { setUser(JSON.parse(cachedUser)) } catch {}
    }

    if (token) {
      apiOffline.me()
        .then((u) => {
          setUser(u)
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u))
        })
        .catch(async () => {
          try {
            const db = getDB()
            const cached = await db.session.toCollection().first()
            if (cached) {
              setUser(cached.user as any)
              localStorage.setItem('accessToken', cached.token)
              localStorage.setItem(AUTH_USER_KEY, JSON.stringify(cached.user))
            } else {
              localStorage.removeItem('accessToken')
              localStorage.removeItem(AUTH_USER_KEY)
              setUser(null)
            }
          } catch {
            localStorage.removeItem('accessToken')
            localStorage.removeItem(AUTH_USER_KEY)
            setUser(null)
          }
        })
        .finally(() => setLoading(false))
    } else {
      localStorage.removeItem(AUTH_USER_KEY)
      setUser(null)
      setLoading(false)
    }
  }, [])

  // Al iniciar sesión o restaurar sesión, intentar vaciar la cola offline
  // sin bloquear el renderizado inicial.
  useEffect(() => {
    if (!loading && user) {
      const schedule = typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? window.requestIdleCallback
        : (cb: () => void) => setTimeout(cb, 100)
      const id = schedule(() => runLoginSync())
      return () => {
        if (typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
          window.cancelIdleCallback(id as number)
        } else {
          clearTimeout(id as number)
        }
      }
    }
  }, [loading, user, runLoginSync])

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiOffline.login(email, password)
    localStorage.setItem('accessToken', res.accessToken)
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(res.user))
    setUser(res.user)
    // Tras iniciar sesión, intentar sincronizar y mostrar diálogo si quedan fallidos.
    setTimeout(() => runLoginSync(), 0)
    return res.user
  }, [runLoginSync])

  const logout = useCallback(() => {
    localStorage.removeItem('accessToken')
    localStorage.removeItem(AUTH_USER_KEY)
    setUser(null)
    setSyncDialogOpen(false)
    setFailedItems([])
  }, [])

  const handleDiscard = useCallback(async () => {
    const count = await clearFailedSyncItems()
    setSyncDialogOpen(false)
    setFailedItems([])
    if (count > 0) {
      toast.success(`${count} operación${count !== 1 ? 'es' : ''} descartada${count !== 1 ? 's' : ''}. Cola limpia.`)
    }
  }, [])

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout])

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SyncErrorDialog
        open={syncDialogOpen}
        items={failedItems}
        onClose={() => setSyncDialogOpen(false)}
        onRetry={() => { setSyncDialogOpen(false); runLoginSync() }}
        onDiscard={handleDiscard}
      />
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
