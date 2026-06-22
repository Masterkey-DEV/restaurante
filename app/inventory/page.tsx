"use client"

import { useMemo, useState, useEffect } from "react"
import { Plus, AlertTriangle, Pencil, Trash2, Trophy, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { useInventory } from "@/hooks/use-inventory"
import { apiOffline as api } from "@/lib/api-offline"

interface ArticuloDisplay {
  id: string
  name: string
  stock: string
  stockValue: number
  stockMin: number
  cost: number
  isLowStock: boolean
  isMediumStock: boolean
}

interface TopProduct {
  rank: number
  name: string
  quantity: number
}

export default function InventoryPage() {
  const { items: apiItems, loading, refetch, updateItem } = useInventory()
  const [topProducts, setTopProducts] = useState<TopProduct[]>([])

  const [searchQuery, setSearchQuery] = useState("")
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ArticuloDisplay | null>(null)
  const [formStock, setFormStock] = useState("")
  const [formMin, setFormMin] = useState("")
  const [formCost, setFormCost] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    api.getTopProducts(today.toISOString(), new Date().toISOString())
      .then((data) => {
        const top: TopProduct[] = (data.top || []).slice(0, 3).map(([id, prod]: any, i: number) => ({
          rank: i + 1, name: prod.name || id, quantity: prod.quantity,
        }))
        setTopProducts(top)
      })
      .catch(() => {})
  }, [])

  const items: ArticuloDisplay[] = useMemo(() =>
    apiItems.map((item) => {
      const sv = Number(item.stock_current)
      const sm = Number(item.stock_minimum)
      return {
        id: item.id,
        name: item.products?.name || "Sin nombre",
        stock: `${sv} ${item.unit_of_measure}`,
        stockValue: sv,
        stockMin: sm,
        cost: Number(item.cost),
        isLowStock: sv <= sm,
        isMediumStock: !(sv <= sm) && sv <= sm * 3,
      }
    }),
    [apiItems]
  )

  const filteredItems = useMemo(() => {
    return items.filter((item) =>
      item.name.toLowerCase().includes(searchQuery.toLowerCase())
    )
  }, [items, searchQuery])

  const totalItems = items.length
  const lowStockCount = items.filter((item) => item.isLowStock).length
  const mediumStockCount = items.filter((item) => item.isMediumStock).length

  const openEditItemModal = (item: ArticuloDisplay) => {
    setEditingItem(item)
    setFormStock(String(item.stockValue))
    setFormMin(String(item.stockMin))
    setFormCost(String(item.cost))
    setIsDialogOpen(true)
  }

  const closeDialog = () => {
    setIsDialogOpen(false)
    setEditingItem(null)
  }

  const handleSaveItem = async () => {
    if (!editingItem) return
    setSaving(true)
    try {
      await updateItem(editingItem.id, {
        stock_current: Number(formStock),
        stock_minimum: Number(formMin),
        cost: Number(formCost),
      })
      closeDialog()
    } catch (e: any) {
      toast.error(e.message || "Error")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando inventario...
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-7">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold">Alertas de Inventario</h2>
              <p className="text-sm text-muted-foreground">
                Administra artículos, edita cantidades y elimina los que ya no uses.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input placeholder="Buscar artículo..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="min-w-[220px]" />
            </div>
          </div>

          <div className="bg-card rounded-lg border overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-4 font-medium text-muted-foreground">Artículo</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Stock</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Mínimo</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-muted-foreground">No se encontraron artículos.</td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={item.id} className="border-b last:border-0">
                      <td className="p-4">
                        <span className="font-medium">{item.name}</span>
                      </td>
                      <td className="p-4 text-center">
                        <span className={cn("px-3 py-1 rounded text-sm font-medium",
                          item.isLowStock ? "bg-red-100 text-red-600" : item.isMediumStock ? "bg-orange-100 text-orange-600" : "text-foreground")}>
                          {item.isLowStock && <AlertTriangle className="h-3 w-3 inline mr-1" />}
                          {item.stock}
                        </span>
                      </td>
                      <td className="p-4 text-center text-sm text-muted-foreground">{item.stockMin}</td>
                      <td className="p-4 text-center space-x-2 flex items-center justify-center">
                        <Button variant="ghost" size="icon" onClick={() => openEditItemModal(item)}>
                          <Pencil className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar inventario</DialogTitle>
              <DialogDescription>Actualiza los datos del artículo.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 mt-4">
              {editingItem && (
                <div className="text-sm font-medium">{editingItem.name}</div>
              )}
              <label className="space-y-2 text-sm">
                <span>Stock actual</span>
                <Input value={formStock} onChange={(e) => setFormStock(e.target.value)} placeholder="0" type="number" />
              </label>
              <label className="space-y-2 text-sm">
                <span>Stock mínimo</span>
                <Input value={formMin} onChange={(e) => setFormMin(e.target.value)} placeholder="0" type="number" />
              </label>
              <label className="space-y-2 text-sm">
                <span>Costo</span>
                <Input value={formCost} onChange={(e) => setFormCost(e.target.value)} placeholder="0" type="number" />
              </label>
            </div>
            <DialogFooter>
              <div className="flex justify-end gap-2 mt-4">
                <DialogClose asChild>
                  <Button variant="outline">Cancelar</Button>
                </DialogClose>
                <Button onClick={handleSaveItem} disabled={saving}>
                  {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Guardar cambios"}
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="col-span-5 space-y-4">
          <h2 className="text-xl font-bold">Resumen de Inventario</h2>

          <div className="bg-card rounded-lg border p-6 space-y-4">
            <div>
              <p className="text-sm text-muted-foreground uppercase tracking-wide mb-2">Estado general</p>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-primary text-primary-foreground rounded-lg p-4">
                  <p className="text-xs uppercase text-primary-foreground/80">Total artículos</p>
                  <p className="text-3xl font-bold">{totalItems}</p>
                </div>
                <div className="bg-card rounded-lg border p-4">
                  <p className="text-xs uppercase text-muted-foreground">Bajos</p>
                  <p className="text-3xl font-bold">{lowStockCount}</p>
                </div>
                <div className="bg-card rounded-lg border p-4 col-span-2">
                  <p className="text-xs uppercase text-muted-foreground">Medio stock</p>
                  <p className="text-3xl font-bold">{mediumStockCount}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-card rounded-lg border p-4">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="h-5 w-5 text-primary" />
              <h3 className="font-bold">Top 3 Productos Vendidos</h3>
            </div>
            <div className="space-y-3">
              {topProducts.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin ventas hoy</p>
              ) : (
                topProducts.map((product) => (
                  <div key={product.rank} className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground w-4">{product.rank}</span>
                      <span className="font-medium">{product.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-primary">{product.quantity}</span>
                      <span className="text-muted-foreground text-sm ml-1">vendidos</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
