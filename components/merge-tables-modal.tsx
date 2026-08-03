"use client"

import { useState, useEffect } from "react"
import { Loader2, Table2, Users } from "lucide-react"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { apiOffline as api } from "@/lib/api-offline"
import type { Table } from "@/lib/types"

interface MergeTablesModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export function MergeTablesModal({ open, onOpenChange, onSuccess }: MergeTablesModalProps) {
  const router = useRouter()
  const [allTables, setAllTables] = useState<Table[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      api.getTables().then((res) => setAllTables(res.data)).catch(() => {})
      setSelected(new Set())
    }
  }, [open])

  const freeTables = allTables.filter((t) => t.status === "libre" && t.active)

  const toggleTable = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleMerge = async () => {
    if (selected.size < 2) return
    setLoading(true)
    try {
      const tableIds = Array.from(selected)
      const res = await api.mergeTables(tableIds)
      onOpenChange(false)
      setSelected(new Set())
      onSuccess?.()
      const numbers = res.table_numbers as number[]
      router.push(`/cajero?table=${numbers[0]}&merged=${numbers.join(',')}&order=${res.order_id}`)
    } catch (e: any) {
      toast.error(e.message || "Error al unir mesas")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); handleMerge(); }}>
          <DialogHeader>
            <DialogTitle>Unir Mesas</DialogTitle>
            <DialogDescription>
              Selecciona las mesas libres que deseas unir en un solo pedido.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-72 overflow-y-auto space-y-2">
            {freeTables.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No hay mesas libres disponibles.</p>
            ) : freeTables.map((t) => {
              const isChecked = selected.has(t.id)
              return (
                <label
                  key={t.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors",
                    isChecked ? "border-primary bg-primary/5" : "border-border hover:bg-accent/50",
                  )}
                >
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => toggleTable(t.id)}
                  />
                  <Table2 className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">Mesa {t.table_number}</p>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Users className="h-3 w-3" />
                    {t.capacity}
                  </div>
                </label>
              )
            })}
          </div>

          <div className="text-xs text-muted-foreground text-center">
            {selected.size < 2
              ? "Selecciona al menos 2 mesas"
              : `${selected.size} mesas seleccionadas`}
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" type="button">Cancelar</Button>
            </DialogClose>
            <Button type="submit" disabled={selected.size < 2 || loading}>
              {loading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Uniendo...</> : "Unir y abrir mesa"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
