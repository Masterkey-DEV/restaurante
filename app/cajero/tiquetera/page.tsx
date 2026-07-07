"use client"

import { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Plus, Search, Edit2, Trash2, RefreshCw, History, Ticket, Loader2, X } from "lucide-react"
import { apiOffline as api } from "@/lib/api-offline"
import { formatCOP } from "@/lib/format"
import type { TiqueteraUser, TiqueteraUsage } from "@/lib/types"

interface FormData {
  name: string
  document: string
  monthly_fee: string
  meals_total: string
  meal_max_price: string
  start_date: string
  end_date: string
  notes: string
}

const emptyForm: FormData = {
  name: "",
  document: "",
  monthly_fee: "",
  meals_total: "",
  meal_max_price: "",
  start_date: "",
  end_date: "",
  notes: "",
}

export default function TiqueteraPage() {
  const router = useRouter()
  const [users, setUsers] = useState<TiqueteraUser[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<TiqueteraUser | null>(null)
  const [form, setForm] = useState<FormData>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [historyUser, setHistoryUser] = useState<TiqueteraUser | null>(null)
  const [usages, setUsages] = useState<TiqueteraUsage[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api.getTiqueteraUsers(false)
      setUsers(res.data || [])
    } catch (e: any) {
      toast.error(e.message || "Error al cargar usuarios de tiquetera")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const filteredUsers = users.filter((u) =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    (u.document || "").toLowerCase().includes(search.toLowerCase())
  )

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setModalOpen(true)
  }

  const openEdit = (u: TiqueteraUser) => {
    setEditing(u)
    setForm({
      name: u.name,
      document: u.document || "",
      monthly_fee: u.monthly_fee ? String(u.monthly_fee) : "",
      meals_total: u.meals_total ? String(u.meals_total) : "",
      meal_max_price: u.meal_max_price ? String(u.meal_max_price) : "",
      start_date: u.start_date ? u.start_date.slice(0, 10) : "",
      end_date: u.end_date ? u.end_date.slice(0, 10) : "",
      notes: u.notes || "",
    })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.error("El nombre es obligatorio")
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        document: form.document.trim() || undefined,
        monthly_fee: Number(form.monthly_fee) || 0,
        meals_total: Number(form.meals_total) || 0,
        meal_max_price: Number(form.meal_max_price) || 0,
        start_date: form.start_date || undefined,
        end_date: form.end_date || undefined,
        notes: form.notes.trim() || undefined,
      }
      if (editing) {
        await api.updateTiqueteraUser(editing.id, payload)
        toast.success("Usuario de tiquetera actualizado")
      } else {
        await api.createTiqueteraUser(payload)
        toast.success("Usuario de tiquetera creado")
      }
      setModalOpen(false)
      fetchUsers()
    } catch (e: any) {
      toast.error(e.message || "Error al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`¿Eliminar a ${name} de la tiquetera?`)) return
    try {
      await api.deleteTiqueteraUser(id)
      toast.success("Usuario eliminado")
      fetchUsers()
    } catch (e: any) {
      toast.error(e.message || "Error al eliminar")
    }
  }

  const handleRenew = async (u: TiqueteraUser) => {
    if (!confirm(`¿Renovar plan de ${u.name}? Se reiniciarán los almuerzos consumidos.`)) return
    try {
      await api.updateTiqueteraUser(u.id, {
        meals_used: 0,
        active: true,
      })
      toast.success(`Plan de ${u.name} renovado`)
      fetchUsers()
    } catch (e: any) {
      toast.error(e.message || "Error al renovar")
    }
  }

  const openHistory = async (u: TiqueteraUser) => {
    setHistoryUser(u)
    setHistoryLoading(true)
    try {
      const res = await api.getTiqueteraUser(u.id)
      setUsages(res.usages || [])
    } catch (e: any) {
      toast.error(e.message || "Error al cargar historial")
    } finally {
      setHistoryLoading(false)
    }
  }

  const mealsRemaining = (u: TiqueteraUser) => Math.max(0, u.meals_total - u.meals_used)
  const isExpired = (u: TiqueteraUser) => {
    if (!u.end_date) return false
    return new Date(u.end_date) < new Date(new Date().toDateString())
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="shrink-0 border-b border-border bg-card px-6 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Ticket className="h-6 w-6 text-primary" />
              Tiquetera
            </h1>
            <p className="text-sm text-muted-foreground">Usuarios con plan mensual de almuerzos</p>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Nuevo usuario
          </button>
        </div>

        <div className="mt-4 relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o documento..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            Cargando...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-muted-foreground gap-3">
            <Ticket className="h-12 w-12 opacity-20" />
            <p className="text-sm">No hay usuarios de tiquetera registrados</p>
            <button
              onClick={openCreate}
              className="text-sm font-medium text-primary hover:underline"
            >
              Registrar el primero
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredUsers.map((u) => (
              <div
                key={u.id}
                className={`rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md ${!u.active || isExpired(u) ? "opacity-70" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{u.name}</h3>
                    {u.document && <p className="text-xs text-muted-foreground">Doc: {u.document}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openHistory(u)}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                      title="Historial"
                    >
                      <History className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => openEdit(u)}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                      title="Editar"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleRenew(u)}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                      title="Renovar plan"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(u.id, u.name)}
                      className="rounded p-1.5 text-destructive hover:bg-destructive/10"
                      title="Eliminar"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-muted p-3">
                    <p className="text-xs text-muted-foreground">Almuerzos</p>
                    <p className="text-lg font-bold">
                      {u.meals_used} <span className="text-sm font-normal text-muted-foreground">/ {u.meals_total}</span>
                    </p>
                    <p className={`text-xs ${mealsRemaining(u) <= 0 ? "text-destructive" : "text-green-600"}`}>
                      {mealsRemaining(u)} disponibles
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted p-3">
                    <p className="text-xs text-muted-foreground">Cubre hasta</p>
                    <p className="text-lg font-bold">{formatCOP(u.meal_max_price)}</p>
                    <p className="text-xs text-muted-foreground">por almuerzo</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Mensualidad: {formatCOP(u.monthly_fee)}</span>
                  <span className={`rounded-full px-2 py-0.5 ${u.active && !isExpired(u) ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                    {u.active && !isExpired(u) ? "Activo" : isExpired(u) ? "Vencido" : "Inactivo"}
                  </span>
                </div>
                {(u.start_date || u.end_date) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Vigencia: {u.start_date ? new Date(u.start_date).toLocaleDateString("es-CO") : "—"} → {u.end_date ? new Date(u.end_date).toLocaleDateString("es-CO") : "—"}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editing ? "Editar usuario" : "Nuevo usuario de tiquetera"}</h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 hover:bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Nombre *</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                  placeholder="Nombre completo"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Documento</label>
                <input
                  value={form.document}
                  onChange={(e) => setForm({ ...form, document: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                  placeholder="NIT / Cédula"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">Mensualidad</label>
                  <input
                    type="number"
                    min={0}
                    value={form.monthly_fee}
                    onChange={(e) => setForm({ ...form, monthly_fee: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Almuerzos del plan</label>
                  <input
                    type="number"
                    min={0}
                    value={form.meals_total}
                    onChange={(e) => setForm({ ...form, meals_total: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                    placeholder="0"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Valor máximo por almuerzo</label>
                <input
                  type="number"
                  min={0}
                  value={form.meal_max_price}
                  onChange={(e) => setForm({ ...form, meal_max_price: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                  placeholder="Ej: 15000"
                />
                <p className="mt-1 text-xs text-muted-foreground">Si la orden supera este valor, la diferencia se cobra aparte.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">Fecha inicio</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Fecha fin</label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Notas</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={2}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none"
                  placeholder="Observaciones..."
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-lg max-h-[80vh] flex flex-col">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Historial: {historyUser.name}</h2>
              <button onClick={() => setHistoryUser(null)} className="rounded p-1 hover:bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              {historyLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : usages.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay consumos registrados</p>
              ) : (
                <div className="space-y-2">
                  {usages.map((us) => (
                    <div key={us.id} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                      <span>Almuerzo consumido</span>
                      <span className="text-muted-foreground">
                        {us.meal_date ? new Date(us.meal_date).toLocaleDateString("es-CO") : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
