"use client"

import { useEffect, useRef, useCallback } from "react"
import { useState } from "react"
import {
  Clock, User, UtensilsCrossed, Package, Play, Check, Loader2, AlertCircle, Radio, Printer,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useKitchen, type KitchenOrder } from "@/hooks/use-kitchen"
import { useNow } from "@/hooks/use-now"
import type { OrderStatus, RestaurantConfig } from "@/lib/types"
import { createRealtime } from "@/lib/realtime"
import { getNetworkState } from "@/lib/network"
import { apiOffline as api } from "@/lib/api-offline"
import { printKitchenOrder } from "@/components/thermal-ticket"
import PrinterSelectModal from "@/components/printer-select-modal"
import {
  isTauri,
  getKitchenPrinter,
  setKitchenPrinter,
  syncKitchenPrinter,
  printKitchenOrderNative,
  buildKitchenPrintPayload,
  tauriErrorMessage,
  type PrinterConfig,
} from "@/lib/tauri-print"

function ElapsedTimer({ createdAt, readyAt }: { createdAt: string; readyAt?: string }) {
  const start = new Date(createdAt).getTime() || Date.now()
  const stop = readyAt ? new Date(readyAt).getTime() || Date.now() : null
  const now = useNow(1000)
  const elapsed = stop ? stop - start : now - start

  const totalSeconds = Math.max(0, Math.floor(elapsed / 1000))
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  const color = stop ? "text-muted-foreground" : totalSeconds < 300 ? "text-green-600" : totalSeconds < 600 ? "text-amber-500" : "text-red-600"
  const text = h > 0 ? `${h} h ${m} min ${s} s` : `${m} min ${s} s`

  return <span className={cn("font-mono text-sm font-semibold", color)}>{text}</span>
}

export default function CocinaPage() {
  const [realtimeStatus, setRealtimeStatus] = useState<"connected" | "disconnected" | "connecting">("disconnected")
  const { orders, loading, error, acceptOrder, markReady, updateItemStatus, refetch } = useKitchen({ poll: realtimeStatus !== 'connected' })
  const [selectedTab, setSelectedTab] = useState<OrderStatus | "all">("all")
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [itemLoading, setItemLoading] = useState<string | null>(null)
  const [config, setConfig] = useState<RestaurantConfig | null>(null)
  const [kitchenModalOpen, setKitchenModalOpen] = useState(false)
  const [pendingPrintOrder, setPendingPrintOrder] = useState<KitchenOrder | null>(null)
  const realtimeRef = useRef<any>(null)

  useEffect(() => {
    let mounted = true
    api.getConfig()
      .then((cfg) => {
        if (!mounted) return
        setConfig(cfg)
      })
      .catch(() => {})
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    let mounted = true
    const initRealtime = async () => {
      try {
        setRealtimeStatus("connecting")
        const { mode } = getNetworkState()
        const realtime = await createRealtime(mode)
        if (!mounted) return
        realtimeRef.current = realtime
        setRealtimeStatus("connected")

        const res = await realtime.subscribe("kitchen:orders")
        if (res.ok) {
          realtime.on("order_updated", () => { if (mounted) refetch({ silent: true }) })
          realtime.on("data_changed", () => { if (mounted) refetch({ silent: true }) })
        }
      } catch {
        if (mounted) setRealtimeStatus("disconnected")
      }
    }
    initRealtime()
    return () => {
      mounted = false
      if (realtimeRef.current) {
        realtimeRef.current.disconnect()
        realtimeRef.current = null
      }
    }
  }, [refetch])

  const filteredOrders = selectedTab === "all"
    ? orders : orders.filter((order) => order.status === selectedTab)

  const getOrdersByStatus = (status: OrderStatus) => orders.filter((o) => o.status === status)

  const statusTabs = [
    { key: "pendiente" as OrderStatus, label: "Pendientes", icon: Clock },
    { key: "preparacion" as OrderStatus, label: "En preparación", icon: UtensilsCrossed },
    { key: "listo" as OrderStatus, label: "Listos", icon: Package },
  ]

  const currentOrder = (id: string) => orders.find((o) => o.id === id)

  const handleAccept = async (id: string) => {
    const order = currentOrder(id)
    if (!order) return
    if (order.status !== "pendiente") {
      toast.info(`El pedido ya fue ${order.status === "preparacion" ? "iniciado" : "procesado"}`)
      refetch({ silent: true })
      return
    }
    setActionLoading(id)
    try { await acceptOrder(id) } catch (e: any) {
      toast.error(e.message || "Error")
      refetch({ silent: true })
    } finally { setActionLoading(null) }
  }

  const handleMarkReady = async (id: string) => {
    const order = currentOrder(id)
    if (!order) return
    if (order.status !== "preparacion") {
      toast.info(`El pedido aún está ${order.status === "pendiente" ? "pendiente" : "en otro estado"}`)
      refetch({ silent: true })
      return
    }
    setActionLoading(id)
    try { await markReady(id) } catch (e: any) {
      toast.error(e.message || "Error")
      refetch({ silent: true })
    } finally { setActionLoading(null) }
  }

  const handleItemToggle = async (itemId: string, currentStatus: string) => {
    setItemLoading(itemId)
    const next = currentStatus === 'listo' ? 'pendiente' : 'listo'
    try { await updateItemStatus(itemId, next) }
    catch (e: any) { toast.error(e.message || "Error al actualizar ítem") }
    finally { setItemLoading(null) }
  }

  const doPrintOrder = async (order: KitchenOrder) => {
    let printingToast: string | number | undefined
    try {
      if (isTauri()) {
        await syncKitchenPrinter()
        let kitchenPrinter = await getKitchenPrinter()
        // Fallback a config de la DB si no hay config local
        if (!kitchenPrinter && config?.kitchen_printer_ip) {
          try {
            const dbConfig: PrinterConfig = {
              type: "tcp",
              ip: config.kitchen_printer_ip,
              port: config.kitchen_printer_port || 9100,
            }
            await setKitchenPrinter(dbConfig)
            kitchenPrinter = dbConfig
          } catch (e) {
            toast.error(tauriErrorMessage(e) || "Error al guardar impresora de cocina")
          }
        }
        if (!kitchenPrinter) {
          setPendingPrintOrder(order)
          setKitchenModalOpen(true)
          return
        }
        const payload = buildKitchenPrintPayload(order, config ? { business_name: config.business_name, nit: config.nit, address: config.address, phone: config.phone } : undefined)
        printingToast = toast.loading("Imprimiendo comanda...")
        const result = await printKitchenOrderNative(payload)
        if (result.success) {
          toast.success(result.message || "Comanda impresa correctamente", { id: printingToast })
        } else {
          toast.warning(result.message || "La impresión no se completó", { id: printingToast })
        }
        return
      }

      printKitchenOrder({
        tableNumber: order.tableLabel,
        items: order.items.map((i) => ({ name: i.name || "Producto", quantity: i.quantity, notes: i.notes })),
        notes: order.notes,
        businessName: config?.business_name,
        nit: config?.nit,
        address: config?.address,
        phone: config?.phone,
      })
    } catch (e: any) {
      const msg = e.message || "Error al imprimir comanda"
      if (printingToast !== undefined) toast.dismiss(printingToast)
      toast.error(msg)
      // Fallback: imprimir comanda en ventana del navegador.
      if (isTauri()) {
        printKitchenOrder({
          tableNumber: order.tableLabel,
          items: order.items.map((i) => ({ name: i.name || "Producto", quantity: i.quantity, notes: i.notes })),
          notes: order.notes,
          businessName: config?.business_name,
          nit: config?.nit,
          address: config?.address,
          phone: config?.phone,
        })
      }
    }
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
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando órdenes...
      </div>
    )
  }

  return (
    <div className="h-full w-full overflow-hidden flex flex-col p-4 md:p-6">
      <div className="flex items-center justify-between mb-4 md:mb-6 flex-wrap gap-2 shrink-0">
        <div className="flex gap-2 flex-wrap">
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

        <div className="flex items-center gap-2">
          <span className={cn("flex items-center gap-1 text-xs", realtimeStatus === "connected" ? "text-green-600" : "text-muted-foreground")}>
            <Radio className={cn("h-3 w-3", realtimeStatus === "connected" && "animate-pulse")} />
            {realtimeStatus === "connected" ? "En vivo" : realtimeStatus === "connecting" ? "Conectando..." : "Offline"}
          </span>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={loading}>
            <Loader2 className={cn("h-4 w-4 mr-1", loading && "animate-spin")} />
            Actualizar
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 mb-4 px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm shrink-0">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="flex-1 overflow-auto min-h-0 -mx-4 px-4 md:-mx-6 md:px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
        {filteredOrders.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Package className="h-12 w-12 mb-2 opacity-30" />
            <p className="text-sm">No hay órdenes en esta categoría</p>
          </div>
        ) : (
          filteredOrders.map((order) => (
            <div key={order.id} className={cn("rounded-lg border-l-4 border p-4", getStatusColor(order.status))}>
              <div className="mb-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className={cn("text-2xl font-bold",
                      order.status === "pendiente" ? "text-[#f97316]" : "text-primary")}>
                      {order.orderNumber}
                    </h3>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                      {order.tableNumbers && order.tableNumbers.length > 0 ? (
                        <><UtensilsCrossed className="h-3 w-3" /><span>{order.tableLabel}</span></>
                      ) : (
                        <><Package className="h-3 w-3" /><span>Para llevar</span></>
                      )}
                      <span className="mx-1">•</span>
                      <User className="h-3 w-3" />
                      <span>{order.waiter}</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <ElapsedTimer createdAt={order.createdAt} readyAt={order.readyAt} />
                    <button
                      onClick={() => doPrintOrder(order)}
                      className="flex items-center gap-1 px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-xs font-semibold hover:bg-primary/20 transition-colors"
                      title="Imprimir comanda"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimir
                    </button>
                  </div>
                </div>
                {order.notes && (
                  <div className="mt-2 px-3 py-2 bg-muted/50 rounded-lg text-xs text-muted-foreground border border-border/50">
                    <span className="font-medium">Notas: </span>{order.notes}
                  </div>
                )}
              </div>

              <div className="space-y-2 mb-4">
                {order.items.map((item, idx) => (
                  <button
                    key={item.id || idx}
                    onClick={() => item.id && handleItemToggle(item.id, item.status || '')}
                    disabled={!item.id || itemLoading === item.id}
                    className={cn(
                      "w-full flex items-start gap-3 p-2 rounded-lg text-left transition-colors",
                      item.completed ? "opacity-50 bg-muted/30" : "hover:bg-primary/5"
                    )}
                  >
                    <span className={cn("flex-shrink-0 w-6 h-6 rounded flex items-center justify-center text-xs font-medium",
                      item.completed ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary")}>
                      {itemLoading === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : `${item.quantity}x`}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={cn("font-medium text-sm", item.completed && "line-through")}>{item.name}</p>
                      {(item.principle || item.soup) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {item.principle && <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-medium">{item.principle}</span>}
                          {item.soup && <span className="text-[10px] bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded font-medium">{item.soup}</span>}
                        </div>
                      )}
                      {item.notes && <p className="text-xs text-[#f97316] whitespace-pre-line mt-1">{item.notes}</p>}
                    </div>
                    {item.completed ? <Check className="h-4 w-4 text-muted-foreground" /> : <div className="h-4 w-4 rounded border border-muted-foreground/30" />}
                  </button>
                ))}
              </div>

              {order.status === "pendiente" && (
                <Button className="w-full" onClick={() => handleAccept(order.id)} disabled={actionLoading === order.id}>
                  {actionLoading === order.id ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                  Iniciar preparación
                </Button>
              )}
              {order.status === "preparacion" && (
                <Button className="w-full" onClick={() => handleMarkReady(order.id)} disabled={actionLoading === order.id}>
                  {actionLoading === order.id ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                  Marcar como Listo
                </Button>
              )}
            </div>
          ))
        )}
      </div>
      <PrinterSelectModal
        open={kitchenModalOpen}
        onClose={() => {
          setKitchenModalOpen(false)
          setPendingPrintOrder(null)
        }}
        onSelected={() => {
          setKitchenModalOpen(false)
          if (pendingPrintOrder) {
            const order = pendingPrintOrder
            setPendingPrintOrder(null)
            doPrintOrder(order)
          }
        }}
        printerKey="kitchen"
      />
      </div>
    </div>
  )
}
