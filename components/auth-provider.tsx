'use client'

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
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

  // Al iniciar sesión o restaurar sesión, intentar vaciar la cola offline.
  useEffect(() => {
    if (!loading && user) {
      runLoginSync()
    }
  }, [loading, user, runLoginSync])

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiOffline.login(email, password)
    localStorage.setItem('accessToken', res.accessToken)
    setUser(res.user)
    // Tras iniciar sesión, intentar sincronizar y mostrar diálogo si quedan fallidos.
    setTimeout(() => runLoginSync(), 0)
    return res.user
  }, [runLoginSync])

  const logout = useCallback(() => {
    localStorage.removeItem('accessToken')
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

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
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
