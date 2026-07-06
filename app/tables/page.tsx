"use client"

import { useState, useEffect } from "react"
import {
  Users, Clock, Check, ArrowLeftRight, ArrowUpDown, Plus, Loader2, ChevronDown,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import Link from "next/link"
import { useTables, type DisplayTable, type TableStatus } from "@/hooks/use-tables"
import { MergeTablesModal } from "@/components/merge-tables-modal"
import { apiOffline as api } from "@/lib/api-offline"

const statusConfig: Record<string, { label: string; bgColor: string; textColor: string; dotColor: string }> = {
  libre: { label: "Libre", bgColor: "bg-card", textColor: "text-foreground", dotColor: "bg-gray-300" },
  ocupada: { label: "Ocupada", bgColor: "bg-[#fce4d6]", textColor: "text-[#c75a00]", dotColor: "bg-[#fca574]" },
  reservada: { label: "Reservada", bgColor: "bg-[#b8860b]", textColor: "text-white", dotColor: "bg-[#b8860b]" },
  pendiente_pago: { label: "Cobro", bgColor: "bg-[#3b82f6]", textColor: "text-white", dotColor: "bg-[#3b82f6]" },
  en_limpieza: { label: "Limpieza", bgColor: "bg-[#eab308]", textColor: "text-white", dotColor: "bg-[#eab308]" },
  fuera_servicio: { label: "Fuera Servicio", bgColor: "bg-[#6b7280]", textColor: "text-white", dotColor: "bg-[#6b7280]" },
}

const statusLabels: Record<TableStatus, string> = {
  libre: "Libre",
  ocupada: "Ocupada",
  reservada: "Reservada",
  pendiente_pago: "Cobro",
  en_limpieza: "Limpieza",
  fuera_servicio: "Fuera Servicio",
}

export default function TablesPage() {
  const { tables, loading, error, refetch } = useTables()
  const [selectedTable, setSelectedTable] = useState<DisplayTable | null>(null)
  const [mergeOpen, setMergeOpen] = useState(false)

  useEffect(() => {
    if (tables.length > 0 && !selectedTable) {
      setSelectedTable(tables[0])
    }
  }, [tables, selectedTable])

  const handleStatusChange = async (tableId: string, status: TableStatus) => {
    try {
      await api.updateTableStatus(tableId, status)
      refetch()
    } catch (e: any) {
      toast.error(e.message || "Error al cambiar estado")
    }
  }

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando mesas...
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col h-full w-full items-center justify-center text-muted-foreground gap-3">
        <p className="text-sm text-destructive font-medium">Error al cargar mesas</p>
        <p className="text-xs">{error}</p>
        <Button variant="outline" size="sm" onClick={refetch}>Reintentar</Button>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full overflow-hidden">
      <div className="flex-1 p-4 md:p-6 overflow-auto min-w-0">
        <div className="flex items-center justify-between mb-4 md:mb-6">
          <div className="flex flex-wrap items-center gap-3 md:gap-6">
            {Object.entries(statusConfig).map(([key, config]) => (
              <div key={key} className="flex items-center gap-2">
                <span className={cn("w-3 h-3 rounded-full", config.dotColor)} />
                <span className="text-sm text-muted-foreground">{config.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] md:grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] lg:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 md:gap-4">
          {tables.map((table) => {
            const config = statusConfig[table.status] || statusConfig.libre
            const isSelected = selectedTable?.id === table.id
            return (
              <div key={table.id} className={cn("relative p-3 md:p-4 rounded-lg border-2 transition-all min-h-[7.5rem] flex flex-col cursor-pointer",
                config.bgColor, config.textColor,
                isSelected ? "border-primary ring-2 ring-primary/20" : "border-transparent",
                "hover:shadow-md")} onClick={() => setSelectedTable(table)}>
                <div className="flex items-center justify-between text-xs opacity-80">
                  <div className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {table.capacity}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <button className="rounded-full p-1 hover:bg-black/10 transition-colors">
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      {Object.entries(statusLabels).map(([key, label]) => {
                        if (key === table.status) return null
                        return (
                          <DropdownMenuItem key={key} onClick={(e) => { e.stopPropagation(); handleStatusChange(table.id, key as TableStatus) }}>
                            <span className={cn("w-2 h-2 rounded-full mr-2", statusConfig[key]?.dotColor || "bg-gray-300")} />
                            {label}
                          </DropdownMenuItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-4xl font-bold">{table.number}</span>
                </div>
                <div className="text-xs text-center">
                  {table.status === "libre" ? "Libre" : table.status === "pendiente_pago" ? <div className="flex items-center justify-center gap-1"><span>💳</span> Cobro</div> : table.status === "en_limpieza" ? "Limpieza" : table.status === "fuera_servicio" ? "Fuera Servicio" : null}
                </div>
                {isSelected && (
                  <div className="absolute -top-2 -right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center">
                    <Check className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="w-[25%] min-w-[16rem] max-w-[22rem] border-l border-border bg-card p-4 md:p-6 flex flex-col overflow-auto">
        {selectedTable ? (
          <>
            <div className="mb-6">
              <h2 className="text-2xl font-bold">Mesa {selectedTable.number}</h2>
              <div className="flex items-center gap-3 mt-2">
                <span className={cn("px-3 py-1 rounded text-sm font-medium",
                  statusConfig[selectedTable.status]?.bgColor, statusConfig[selectedTable.status]?.textColor)}>
                  {statusConfig[selectedTable.status]?.label || selectedTable.status}
                </span>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  <span>Capacidad: {selectedTable.capacity}</span>
                </div>
              </div>
            </div>

            <Link href={`/cajero?table=${selectedTable.number}`}>
              <Button className="w-full mb-6 bg-primary hover:bg-primary/90">
                <Plus className="h-4 w-4 mr-2" />
                Abrir Mesa
              </Button>
            </Link>

            <div className="relative mb-4">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">Acciones Rápidas</span>
              </div>
            </div>

            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start" onClick={() => setMergeOpen(true)}>
                <ArrowUpDown className="h-4 w-4 mr-3" /> Unir mesas
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <ArrowLeftRight className="h-4 w-4 mr-3" /> Cambiar mesa
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <ArrowLeftRight className="h-4 w-4 mr-3" /> Transferir pedido
              </Button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-center">
            Seleccione una mesa ocupada para ver el detalle de la cuenta.
          </div>
        )}
      </div>

      <MergeTablesModal open={mergeOpen} onOpenChange={setMergeOpen} onSuccess={refetch} />
    </div>
  )
}
