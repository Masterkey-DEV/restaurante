"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import { apiOffline as api } from "@/lib/api-offline"
import type { CashRegister } from "@/lib/types"
import { formatCOP } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Loader2, ArrowLeft, Lock, Calculator, Wallet, Coins, AlertTriangle, RefreshCw, ClipboardList, FileText } from "lucide-react"
import Link from "next/link"
import { createRealtime } from "@/lib/realtime"
import { getNetworkState } from "@/lib/network"

interface PendingOrder {
  id: string
  status: string
  total: number
  created_at: string
  notes?: string
  tables?: { table_number: number }
  order_tables?: { table_id: string; tables?: { table_number: number } }[]
  order_items?: { id: string; product_id: string; quantity: number; unit_price: number; notes?: string; products?: { name: string } }[]
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  GENERADO: "Generado",
  PAGADO: "Pagado",
  EN_COLA_COCINA: "En cocina",
  EN_PREPARACION: "En preparación",
  LISTO: "Listo",
  ENTREGADO: "Entregado",
}

export default function CierreCajaPage() {
  const router = useRouter()
  const [register, setRegister] = useState<CashRegister | null>(null)
  const [loadingFetch, setLoadingFetch] = useState(true)
  const [fetchError, setFetchError] = useState("")
  const [montoContado, setMontoContado] = useState("")
  const [observaciones, setObservaciones] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [liveConnected, setLiveConnected] = useState(false)
  const [pendingOrders, setPendingOrders] = useState<PendingOrder[]>([])
  const [loadingOrders, setLoadingOrders] = useState(true)
  const [orderActions, setOrderActions] = useState<Record<string, string>>({})
  const realtimeRef = useRef<any>(null)

  const fetchRegister = () => {
    setRefreshing(true)
    setFetchError("")
    api.getCurrentRegister()
      .then((reg) => {
        if (!reg) {
          setFetchError("No hay una caja abierta actualmente.")
          setRegister(null)
          return
        }
        setRegister(reg)
      })
      .catch((e) => {
        console.error("getCurrentRegister error:", e)
        setFetchError("Error al consultar la caja. Verifique la conexión.")
      })
      .finally(() => { setLoadingFetch(false); setRefreshing(false) })
  }

  const fetchPendingOrders = () => {
    setLoadingOrders(true)
    api.getPendingOrders()
      .then((orders) => {
        setPendingOrders(orders || [])
        const defaultActions: Record<string, string> = {}
        for (const o of orders || []) {
          defaultActions[o.id] = "dejar"
        }
        setOrderActions(defaultActions)
      })
      .catch(() => {})
      .finally(() => setLoadingOrders(false))
  }

  useEffect(() => {
    setLoadingFetch(true)
    fetchRegister()
    fetchPendingOrders()
    let mounted = true

    const initRealtime = async () => {
      try {
        const { mode } = getNetworkState()
        const realtime = await createRealtime(mode)
        realtimeRef.current = realtime
        setLiveConnected(true)

        const liveReg = await api.getCurrentRegister()
        if (!mounted || !liveReg) return

        const channel = `cash-register:${liveReg.id}`
        const res = await realtime.subscribe(channel)
        if (!res.ok) return

        realtime.on("totals_changed", (payload: any) => {
          if (!mounted) return
          const p = payload?.payload || payload
          console.log('[CajaDashboard] realtime totals_changed received:', p)
          setRegister((prev) => {
            if (!prev) return prev
            return {
              ...prev,
              total_sales: Number(p.total_sales ?? prev.total_sales),
              total_manual_income: Number(p.total_manual_income ?? prev.total_manual_income),
              total_manual_expenses: Number(p.total_manual_expenses ?? prev.total_manual_expenses),
              expected_cash: Number(p.expected_cash ?? prev.expected_cash),
              status: p.status || prev.status,
              counted_cash: p.counted_cash != null ? Number(p.counted_cash) : prev.counted_cash,
              difference: p.difference != null ? Number(p.difference) : prev.difference,
              closed_at: p.closed_at || prev.closed_at,
            }
          })
        })
      } catch (e) {
        console.warn("Realtime setup failed, falling back to polling", e)
        setLiveConnected(false)
      }
    }

    initRealtime()

    const pollInterval = setInterval(() => {
      if (!mounted) return
      api.getCurrentRegister().then((reg) => {
        if (reg && mounted) setRegister(reg)
      }).catch((e) => { console.error('[CajaDashboard] polling fetch failed:', e) })
    }, 10000)

    return () => {
      mounted = false
      clearInterval(pollInterval)
      if (realtimeRef.current) {
        try {
          realtimeRef.current.disconnect()
        } catch (e) { console.error('[CajaDashboard] disconnect failed:', e) }
        realtimeRef.current = null
      }
    }
  }, [])

  const montoInicial = Number(register?.initial_amount ?? 0)
  const ventasTurno = Number(register?.total_sales ?? 0)
  const ingresosManuales = Number(register?.total_manual_income ?? 0)
  const egresos = Number(register?.total_manual_expenses ?? 0)
  const horasAbierta = register ? Math.round((Date.now() - new Date(register.opened_at).getTime()) / (1000 * 60 * 60) * 10) / 10 : 0
  const cajaVencida = horasAbierta > 24

  const montoEsperado = useMemo(
    () => montoInicial + ventasTurno + ingresosManuales - egresos,
    [montoInicial, ventasTurno, ingresosManuales, egresos],
  )

  const contadoNum = montoContado === "" ? 0 : Number(montoContado)

  const diferencia = useMemo(() => contadoNum - montoEsperado, [contadoNum, montoEsperado])

  const sobrante = useMemo(() => (diferencia > 0 ? diferencia : 0), [diferencia])
  const faltante = useMemo(() => (diferencia < 0 ? Math.abs(diferencia) : 0), [diferencia])
  const cuadrado = diferencia === 0 && montoContado !== ""

  const getTableNumbers = (order: PendingOrder): string => {
    const nums: number[] = []
    if (order.tables?.table_number) nums.push(order.tables.table_number)
    if (order.order_tables) {
      for (const ot of order.order_tables) {
        if (ot.tables?.table_number && !nums.includes(ot.tables.table_number)) {
          nums.push(ot.tables.table_number)
        }
      }
    }
    return nums.length > 0 ? nums.join(", ") : "—"
  }

  const handleSubmit = async () => {
    if (!register) return
    if (montoContado === "" || isNaN(Number(montoContado))) {
      setSubmitError("Debe ingresar el monto contado (dinero físico en caja).")
      return
    }
    setSubmitting(true)
    setSubmitError("")
    try {
      const actions = Object.entries(orderActions)
        .filter(([, action]) => action !== "dejar")
        .map(([order_id, action]) => ({ order_id, action }))

      await api.closeRegister(register.id, {
        counted_cash: contadoNum,
        observations: observaciones.trim() || undefined,
        order_actions: actions.length > 0 ? actions : undefined,
      })
      router.push("/cajero")
    } catch (e: any) {
      setSubmitError(e.message || "Error al cerrar la caja.")
    } finally {
      setSubmitting(false)
    }
  }

  if (loadingFetch) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          <p className="text-sm text-zinc-400">Consultando caja activa...</p>
        </div>
      </div>
    )
  }

  if (fetchError) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-zinc-950 p-4">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800">
            <Wallet className="h-6 w-6 text-zinc-400" />
          </div>
          <p className="text-zinc-300 text-sm">{fetchError}</p>
          <Link
            href="/cajero"
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Volver al punto de venta
          </Link>
        </div>
      </div>
    )
  }

  if (!register) return null

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-zinc-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <Link
          href="/cajero"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 mb-4 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver al punto de venta
        </Link>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
          <div className="border-b border-zinc-800 px-6 py-5">
            <div className="flex items-center gap-3 mb-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800">
                <Calculator className="h-5 w-5 text-zinc-300" />
              </div>
              <div className="flex-1">
                <h1 className="text-lg font-bold text-white">Cierre de Caja</h1>
                <p className="text-xs text-zinc-500">
                  Abierta desde {new Date(register.opened_at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {" · "}<span className={cn(horasAbierta > 24 ? "text-amber-400" : "", "font-medium")}>{horasAbierta}h abierta</span>
                </p>
              </div>
              <button onClick={fetchRegister} disabled={refreshing}
                className="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-50">
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                {refreshing ? "Actualizando..." : "Refrescar"}
              </button>
            </div>
          </div>

          {cajaVencida && (
            <div className="bg-amber-950/30 border border-amber-800/50 rounded-xl px-4 py-3 flex items-start gap-2.5 mx-6 mt-4">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm text-amber-300 font-medium">Caja vencida</p>
                <p className="text-xs text-amber-400/80">Esta caja lleva más de 24 horas abierta. Revise los valores cuidadosamente antes de cerrar.</p>
              </div>
            </div>
          )}

          <div className="px-6 py-5 space-y-5">
            {/* Monto Inicial */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1.5">
                <Lock className="h-3 w-3" /> Monto Inicial de Apertura
              </label>
              <p className="text-2xl font-bold text-white tabular-nums">
                {formatCOP(montoInicial)}
              </p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Valor fijado al abrir la caja — no se modifica
              </p>
            </div>

            <div className="h-px bg-zinc-800" />

            {/* Resumen de movimientos */}
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-zinc-800/50 rounded-lg px-3 py-2.5">
                <span className="block text-[10px] text-zinc-500 mb-0.5">Ventas del Turno</span>
                <span className="text-sm font-semibold text-white tabular-nums">+{formatCOP(ventasTurno)}</span>
              </div>
              <div className="bg-zinc-800/50 rounded-lg px-3 py-2.5">
                <span className="block text-[10px] text-zinc-500 mb-0.5">Ingresos Manuales</span>
                <span className="text-sm font-semibold text-white tabular-nums">+{formatCOP(ingresosManuales)}</span>
              </div>
              <div className="bg-zinc-800/50 rounded-lg px-3 py-2.5">
                <span className="block text-[10px] text-zinc-500 mb-0.5">Egresos</span>
                <span className="text-sm font-semibold text-red-400 tabular-nums">−{formatCOP(egresos)}</span>
              </div>
            </div>

            <div className="h-px bg-zinc-800" />

            {/* Monto Esperado */}
            <div className="bg-zinc-800/30 border border-zinc-800 rounded-xl px-4 py-3.5">
              <div className="flex items-center gap-1.5 mb-1">
                <Calculator className="h-3.5 w-3.5 text-zinc-500" />
                <span className="text-xs font-medium text-zinc-500">Monto Esperado en Caja</span>
              </div>
              <p className="text-2xl font-bold text-white tabular-nums">{formatCOP(montoEsperado)}</p>
              <p className="text-[10px] text-zinc-600 mt-1 font-mono">
                apertura + ventas + ingresos − egresos
              </p>
            </div>

            {/* Pedidos Pendientes */}
            {loadingOrders ? (
              <div className="flex items-center justify-center py-3 text-zinc-500 text-xs gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Consultando pedidos pendientes...
              </div>
            ) : pendingOrders.length > 0 ? (
              <div>
                <div className="flex items-center gap-1.5 mb-3">
                  <ClipboardList className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-medium text-amber-400">Pedidos Pendientes ({pendingOrders.length})</span>
                </div>
                <div className="space-y-3 max-h-56 overflow-y-auto pr-1 scrollbar-thin">
                  {pendingOrders.map((order) => {
                    const tableNums = getTableNumbers(order)
                    return (
                      <div key={order.id} className="bg-zinc-800/50 border border-zinc-700/50 rounded-lg px-3.5 py-3">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">
                                Mesa {tableNums}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-700 text-zinc-300">
                                {ORDER_STATUS_LABELS[order.status] || order.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-0.5">
                              {order.order_items?.slice(0, 4).map((item, idx) => (
                                <span key={item.id || idx}>
                                  {item.quantity}x {item.products?.name || "Producto"}{idx < Math.min((order.order_items?.length || 0), 4) - 1 ? ", " : ""}
                                </span>
                              ))}
                              {(order.order_items?.length || 0) > 4 && (
                                <span className="text-zinc-600"> +{order.order_items!.length - 4} más</span>
                              )}
                            </div>
                            {order.notes && (
                              <p className="text-[10px] text-zinc-600 mt-0.5 truncate">Nota: {order.notes}</p>
                            )}
                          </div>
                          <span className="text-sm font-bold text-white tabular-nums shrink-0">
                            {formatCOP(Number(order.total))}
                          </span>
                        </div>
                        <select
                          value={orderActions[order.id] || "dejar"}
                          onChange={(e) => setOrderActions((prev) => ({ ...prev, [order.id]: e.target.value }))}
                          className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-300 focus:outline-none focus:ring-1 focus:ring-amber-500/50"
                        >
                          <option value="dejar">Dejar como está</option>
                          <option value="FINALIZADO">Finalizar pedido</option>
                          <option value="CANCELADO">Cancelar pedido</option>
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 py-2 text-zinc-600 text-xs">
                <FileText className="h-3.5 w-3.5" />
                No hay pedidos pendientes
              </div>
            )}

            {/* Monto Contado */}
            <div>
              <label htmlFor="monto-contado" className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 mb-1.5">
                <Coins className="h-3.5 w-3.5" /> Monto Contado (Efectivo Real)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 text-sm font-medium">$</span>
                <input
                  id="monto-contado"
                  type="number"
                  inputMode="numeric"
                  value={montoContado}
                  onChange={(e) => {
                    setMontoContado(e.target.value)
                    setSubmitError("")
                  }}
                  placeholder="0"
                  className="w-full h-12 pl-8 pr-4 text-lg font-bold text-white bg-zinc-800 border border-zinc-700 rounded-xl placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/50 transition-all tabular-nums"
                />
              </div>
              <p className="text-[11px] text-zinc-600 mt-1.5">
                Digite manualmente el dinero físico que tiene en la caja
              </p>
            </div>

            {/* Sobrante / Faltante / Cuadrado */}
            {montoContado !== "" && (
              <div
                className={`border rounded-xl px-4 py-4 text-center transition-all ${
                  cuadrado
                    ? "bg-blue-950/30 border-blue-900"
                    : sobrante > 0
                      ? "bg-emerald-950/30 border-emerald-900"
                      : "bg-red-950/30 border-red-900"
                }`}
              >
                {cuadrado ? (
                  <>
                    <p className="text-xs font-medium text-blue-400 uppercase tracking-wider mb-1">Caja Cuadrada</p>
                    <p className="text-2xl font-bold text-blue-300">$0</p>
                    <p className="text-[11px] text-blue-500/70 mt-1">
                      El monto contado coincide exactamente con el esperado
                    </p>
                  </>
                ) : sobrante > 0 ? (
                  <>
                    <p className="text-xs font-medium text-emerald-400 uppercase tracking-wider mb-1">Sobrante</p>
                    <p className="text-2xl font-bold text-emerald-300">+{formatCOP(sobrante)}</p>
                    <p className="text-[11px] text-emerald-500/70 mt-1">
                      Hay dinero excedente en caja
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium text-red-400 uppercase tracking-wider mb-1">Faltante</p>
                    <p className="text-2xl font-bold text-red-300">{formatCOP(faltante)}</p>
                    <p className="text-[11px] text-red-500/70 mt-1">
                      Hace falta dinero en caja
                    </p>
                  </>
                )}
              </div>
            )}

            {/* Observaciones */}
            <div>
              <label htmlFor="observaciones" className="block text-xs font-medium text-zinc-500 mb-1.5">
                Observaciones (opcional)
              </label>
              <textarea
                id="observaciones"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej: Faltante por pago a proveedor pendiente..."
                rows={2}
                className="w-full px-3 py-2.5 text-sm text-white bg-zinc-800 border border-zinc-700 rounded-xl placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/50 transition-all resize-none"
              />
            </div>

            {/* Submit error */}
            {submitError && (
              <div className="bg-red-950/50 border border-red-900/50 rounded-lg px-3 py-2.5 text-xs text-red-400">
                {submitError}
              </div>
            )}

            {/* Botón confirmar */}
            <button
              onClick={handleSubmit}
              disabled={submitting || montoContado === ""}
              className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-amber-600 text-white font-bold text-sm hover:bg-amber-500 active:scale-[0.98] transition-all disabled:opacity-30 disabled:cursor-not-allowed disabled:active:scale-100 shadow-lg shadow-amber-600/20"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cerrando caja...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Confirmar Cierre de Caja
                </>
              )}
            </button>

            <p className="text-center text-[10px] text-zinc-600">
              Esta acción es irreversible. Las mesas se liberarán. Verifique los valores antes de confirmar.
            </p>

            {/* Diagnóstico (colapsable) */}
            {register && (
              <details className="mt-3">
                <summary className="text-[10px] text-zinc-700 cursor-pointer hover:text-zinc-500 select-none">Diagnóstico</summary>
                <div className="mt-1.5 p-2 bg-zinc-950 border border-zinc-800 rounded text-[10px] font-mono text-zinc-500 space-y-0.5">
                  <div>raw total_sales: {JSON.stringify(register.total_sales)}</div>
                  <div>raw total_manual_income: {JSON.stringify(register.total_manual_income)}</div>
                  <div>raw total_manual_expenses: {JSON.stringify(register.total_manual_expenses)}</div>
                  <div>raw expected_cash: {JSON.stringify(register.expected_cash)}</div>
                  <div>montoInicial={montoInicial} ventasTurno={ventasTurno} ingresos={ingresosManuales} egresos={egresos} esperado={montoEsperado}</div>
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
