"use client"

import { useState } from "react"
import {
  Clock, User, UtensilsCrossed, Package, Play, Check, Loader2, RefreshCw, AlertCircle,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useKitchen } from "@/hooks/use-kitchen"
import type { OrderStatus } from "@/lib/types"

export default function KitchenPage() {
  const { orders, loading, error, acceptOrder, markReady, refetch } = useKitchen()
  const [selectedTab, setSelectedTab] = useState<OrderStatus | "all">("all")
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const filteredOrders = selectedTab === "all"
    ? orders
    : orders.filter((order) => order.status === selectedTab)

  const getOrdersByStatus = (status: OrderStatus) =>
    orders.filter((o) => o.status === status)

  const statusTabs = [
    { key: "pendiente" as OrderStatus, label: "Pendientes", icon: Clock },
    { key: "preparacion" as OrderStatus, label: "En preparación", icon: UtensilsCrossed },
    { key: "listo" as OrderStatus, label: "Listos", icon: Package },
  ]

  const handleAccept = async (id: string) => {
    setActionLoading(id)
    try { await acceptOrder(id) } catch (e: any) { toast.error(e.message || "Error") }
    finally { setActionLoading(null) }
  }

  const handleMarkReady = async (id: string) => {
    setActionLoading(id)
    try { await markReady(id) } catch (e: any) { toast.error(e.message || "Error") }
    finally { setActionLoading(null) }
  }

  const getStatusColor = (status: OrderStatus) => {
    switch (status) {
      case "pendiente": return "border-l-[#f97316] bg-[#fff7ed]"
      case "preparacion": return "border-l-primary bg-card"
      case "listo": return "border-l-primary bg-[#f0fdf4]"
    }
  }

  const getTimeColor = (status: OrderStatus) => {
    switch (status) {
      case "pendiente": return "bg-[#f97316] text-white"
      case "preparacion": return "bg-muted text-muted-foreground"
      case "listo": return "bg-primary/10 text-primary"
    }
  }

  if (loading && orders.length === 0) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando órdenes...
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2">
          <button onClick={() => setSelectedTab("all")}
            className={cn("px-4 py-2 rounded-full text-sm font-medium transition-colors",
              selectedTab === "all" ? "bg-primary text-primary-foreground" : "bg-card text-foreground border border-border hover:bg-accent")}>
            Todas ({orders.length})
          </button>
          {statusTabs.map((tab) => {
            const Icon = tab.icon
            const count = getOrdersByStatus(tab.key).length
            const isActive = selectedTab === tab.key
            return (
              <button key={tab.key} onClick={() => setSelectedTab(tab.key)}
                className={cn("flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors",
                  isActive ? "bg-primary text-primary-foreground" : "bg-card text-foreground border border-border hover:bg-accent")}>
                {tab.key === "pendiente" && <span className="w-2 h-2 rounded-full bg-current" />}
                {tab.key !== "pendiente" && <Icon className="h-4 w-4" />}
                {tab.label} ({count})
              </button>
            )
          })}
        </div>

        <Button variant="outline" size="sm" onClick={refetch} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4 mr-1", loading && "animate-spin")} />
          Actualizar
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 mb-4 px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        {filteredOrders.length === 0 ? (
          <div className="col-span-3 flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Package className="h-12 w-12 mb-2 opacity-30" />
            <p className="text-sm">No hay órdenes en esta categoría</p>
          </div>
        ) : (
          filteredOrders.map((order) => (
            <div key={order.id} className={cn("rounded-lg border-l-4 border p-4", getStatusColor(order.status))}>
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className={cn("text-2xl font-bold",
                    order.status === "pendiente" ? "text-[#f97316]" : "text-primary")}>
                    {order.orderNumber}
                  </h3>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                    {order.tableNumber ? (
                      <><UtensilsCrossed className="h-3 w-3" /><span>Mesa {order.tableNumber}</span></>
                    ) : (
                      <><Package className="h-3 w-3" /><span>Para llevar</span></>
                    )}
                    <span className="mx-1">•</span>
                    <User className="h-3 w-3" />
                    <span>{order.waiter}</span>
                  </div>
                </div>
                <span className={cn("px-2 py-1 rounded text-xs font-medium flex items-center gap-1", getTimeColor(order.status))}>
                  <Clock className="h-3 w-3" />
                  {order.time}
                </span>
              </div>

              <div className="space-y-3 mb-4">
                {order.items.map((item, idx) => (
                  <div key={idx} className={cn("flex items-start gap-3", item.completed && "opacity-50")}>
                    <span className={cn("flex-shrink-0 w-6 h-6 rounded flex items-center justify-center text-xs font-medium",
                      item.completed ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary")}>
                      {item.quantity}x
                    </span>
                    <div className="flex-1">
                      <p className={cn("font-medium text-sm", item.completed && "line-through")}>{item.name}</p>
                      {item.notes && <p className="text-xs text-[#f97316] whitespace-pre-line">{item.notes}</p>}
                    </div>
                    {item.completed && <Check className="h-4 w-4 text-muted-foreground" />}
                  </div>
                ))}
              </div>

              {order.status === "pendiente" && (
                <Button className="w-full bg-primary hover:bg-primary/90" onClick={() => handleAccept(order.id)} disabled={actionLoading === order.id}>
                  {actionLoading === order.id ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                  Iniciar preparación
                </Button>
              )}
              {order.status === "preparacion" && (
                <Button className="w-full bg-primary hover:bg-primary/90" onClick={() => handleMarkReady(order.id)} disabled={actionLoading === order.id}>
                  {actionLoading === order.id ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                  Marcar como Listo
                </Button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
