"use client"

import { useState, useEffect } from "react"
import { Plus, Pencil, Trash2, Loader2, Package, Utensils, Table2, Search, AlertTriangle } from "lucide-react"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import type { Product, Category, Table } from "@/lib/types"

type Tab = "productos" | "inventario" | "mesas"
const TABS: { key: Tab; label: string; icon: typeof Package }[] = [
  { key: "productos", label: "Productos", icon: Utensils },
  { key: "inventario", label: "Inventario", icon: Package },
  { key: "mesas", label: "Mesas", icon: Table2 },
]

export default function GerentePage() {
  const [tab, setTab] = useState<Tab>("productos")
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Panel de Administración</h1>
      <div className="flex gap-2 mb-6">
        {TABS.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={cn("flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                tab === t.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground border border-border hover:bg-accent")}>
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          )
        })}
      </div>
      {tab === "productos" && <ProductosPanel />}
      {tab === "inventario" && <InventarioPanel />}
      {tab === "mesas" && <MesasPanel />}
    </div>
  )
}

function ProductosPanel() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", price: "", code: "", category_id: "", description: "", image_url: "" })

  useEffect(() => {
    Promise.all([api.getProducts(), api.getCategories()])
      .then(([p, c]) => { setProducts(p.data); setCategories(c.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const openCreate = () => {
    setEditing(null)
    setForm({ name: "", price: "", code: `P-${Date.now()}`, category_id: categories[0]?.id || "", description: "", image_url: "" })
    setOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    setForm({ name: p.name, price: String(p.price), code: p.code, category_id: p.category_id, description: p.description || "", image_url: p.image_url || "" })
    setOpen(true)
  }

  const handleSave = async () => {
    if (!form.name.trim() || !form.price) return
    setSaving(true)
    try {
      const payload = { name: form.name, price: Number(form.price), code: form.code, category_id: form.category_id || null, description: form.description || null, image_url: form.image_url || null }
      if (editing) {
        const updated = await api.updateProduct(editing.id, payload)
        setProducts((prev) => prev.map((p) => (p.id === editing.id ? { ...p, ...updated } : p)))
      } else {
        const created = await api.createProduct(payload)
        setProducts((prev) => [created, ...prev])
      }
      setOpen(false)
    } catch (e: any) { alert(e.message) }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar este producto?")) return
    try {
      await api.deleteProduct(id)
      setProducts((prev) => prev.filter((p) => p.id !== id))
    } catch (e: any) { alert(e.message) }
  }

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())
  )

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <Input placeholder="Buscar producto..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
        <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Nuevo Producto</Button>
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Código</th>
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Nombre</th>
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Categoría</th>
            <th className="text-right p-3 text-sm font-medium text-muted-foreground">Precio</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Sin productos</td></tr>
            ) : filtered.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="p-3 text-sm text-muted-foreground">{p.code}</td>
                <td className="p-3 font-medium">{p.name}</td>
                <td className="p-3 text-sm text-muted-foreground">{p.categories?.name || "—"}</td>
                <td className="p-3 text-right font-medium">${Number(p.price).toLocaleString("es-CO")}</td>
                <td className="p-3 text-center space-x-1">
                  <Button variant="ghost" size="icon" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(p.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar Producto" : "Nuevo Producto"}</DialogTitle>
            <DialogDescription>Completa los datos del producto.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span>Nombre *</span>
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </label>
              <label className="space-y-1 text-sm">
                <span>Código</span>
                <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span>Precio *</span>
                <Input type="number" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
              </label>
              <label className="space-y-1 text-sm">
                <span>Categoría</span>
                <select value={form.category_id} onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                  className="w-full h-9 px-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary/50">
                  <option value="">Sin categoría</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
            <label className="space-y-1 text-sm">
              <span>Descripción</span>
              <Input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </label>
            <label className="space-y-1 text-sm">
              <span>URL de imagen</span>
              <Input value={form.image_url} onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))} />
            </label>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : editing ? "Guardar cambios" : "Crear producto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function InventarioPanel() {
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ stock_current: "", stock_minimum: "", cost: "", unit_of_measure: "" })

  useEffect(() => {
    api.getInventory()
      .then(setItems).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const openEdit = (item: any) => {
    setEditing(item)
    setForm({
      stock_current: String(item.stock_current || 0),
      stock_minimum: String(item.stock_minimum || 0),
      cost: String(item.cost || 0),
      unit_of_measure: item.unit_of_measure || "unidad",
    })
    setOpen(true)
  }

  const handleSave = async () => {
    if (!editing) return
    setSaving(true)
    try {
      const updated = await api.updateInventory(editing.id, {
        stock_current: Number(form.stock_current),
        stock_minimum: Number(form.stock_minimum),
        cost: Number(form.cost),
        unit_of_measure: form.unit_of_measure,
      })
      setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, ...updated } : i)))
      setOpen(false)
    } catch (e: any) { alert(e.message) }
    finally { setSaving(false) }
  }

  const filtered = items.filter((i) =>
    (i.products?.name || "").toLowerCase().includes(search.toLowerCase())
  )

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <Input placeholder="Buscar en inventario..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Producto</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Stock Actual</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Mínimo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Costo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">U. Medida</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Sin inventario</td></tr>
            ) : filtered.map((item) => {
              const isLow = Number(item.stock_current) <= Number(item.stock_minimum)
              return (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{item.products?.name || "—"}</td>
                  <td className={cn("p-3 text-center font-medium", isLow ? "text-destructive" : "")}>
                    {isLow && <AlertTriangle className="h-3 w-3 inline mr-1" />}
                    {item.stock_current}
                  </td>
                  <td className="p-3 text-center text-muted-foreground">{item.stock_minimum}</td>
                  <td className="p-3 text-center">${Number(item.cost).toLocaleString("es-CO")}</td>
                  <td className="p-3 text-center text-muted-foreground">{item.unit_of_measure}</td>
                  <td className="p-3 text-center">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(item)}><Pencil className="h-4 w-4" /></Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Inventario</DialogTitle>
            <DialogDescription>{editing?.products?.name || ""}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 mt-2">
            <label className="space-y-1 text-sm">
              <span>Stock actual</span>
              <Input type="number" value={form.stock_current} onChange={(e) => setForm((f) => ({ ...f, stock_current: e.target.value }))} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Stock mínimo</span>
              <Input type="number" value={form.stock_minimum} onChange={(e) => setForm((f) => ({ ...f, stock_minimum: e.target.value }))} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Costo</span>
              <Input type="number" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Unidad de medida</span>
              <Input value={form.unit_of_measure} onChange={(e) => setForm((f) => ({ ...f, unit_of_measure: e.target.value }))} />
            </label>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Guardar cambios"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function MesasPanel() {
  const [tables, setTables] = useState<Table[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Table | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ table_number: "", capacity: "" })

  useEffect(() => {
    api.getTables().then((res) => setTables(res.data)).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const openCreate = () => {
    setEditing(null)
    setForm({ table_number: String(tables.length + 1), capacity: "4" })
    setOpen(true)
  }

  const openEdit = (t: Table) => {
    setEditing(t)
    setForm({ table_number: String(t.table_number), capacity: String(t.capacity) })
    setOpen(true)
  }

  const handleSave = async () => {
    if (!form.table_number || !form.capacity) return
    setSaving(true)
    try {
      const payload = { table_number: Number(form.table_number), capacity: Number(form.capacity) }
      if (editing) {
        const updated = await api.updateTable(editing.id, payload)
        setTables((prev) => prev.map((t) => (t.id === editing.id ? { ...t, ...updated } : t)))
      } else {
        const created = await api.createTable(payload)
        setTables((prev) => [created, ...prev])
      }
      setOpen(false)
    } catch (e: any) { alert(e.message) }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar esta mesa?")) return
    try {
      await api.deleteTable(id)
      setTables((prev) => prev.filter((t) => t.id !== id))
    } catch (e: any) { alert(e.message) }
  }

  const statusLabel: Record<string, string> = { libre: "Libre", ocupada: "Ocupada", reservada: "Reservada", pendiente_pago: "Cobro" }

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-muted-foreground">{tables.length} mesas registradas</span>
        <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Nueva Mesa</Button>
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">N°</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Capacidad</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Estado</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {tables.length === 0 ? (
              <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">Sin mesas</td></tr>
            ) : tables.map((t) => (
              <tr key={t.id} className="border-b last:border-0">
                <td className="p-3 font-bold text-lg">{t.table_number}</td>
                <td className="p-3 text-center">{t.capacity} personas</td>
                <td className="p-3 text-center">
                  <span className={cn("px-2 py-1 rounded text-xs font-medium",
                    t.status === "libre" ? "bg-gray-100 text-gray-600" : t.status === "ocupada" ? "bg-orange-100 text-orange-600" : "bg-blue-100 text-blue-600")}>
                    {statusLabel[t.status] || t.status}
                  </span>
                </td>
                <td className="p-3 text-center space-x-1">
                  <Button variant="ghost" size="icon" onClick={() => openEdit(t)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(t.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar Mesa" : "Nueva Mesa"}</DialogTitle>
            <DialogDescription>Configura la mesa.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 mt-2">
            <label className="space-y-1 text-sm">
              <span>Número *</span>
              <Input type="number" value={form.table_number} onChange={(e) => setForm((f) => ({ ...f, table_number: e.target.value }))} />
            </label>
            <label className="space-y-1 text-sm">
              <span>Capacidad *</span>
              <Input type="number" value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))} />
            </label>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : editing ? "Guardar cambios" : "Crear mesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
