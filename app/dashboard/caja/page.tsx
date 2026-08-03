"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useRouter } from "next/navigation"
import { apiOffline as api } from "@/lib/api-offline"
import type { CashRegister } from "@/lib/types"
import { formatCOP } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Loader2, ArrowLeft, Lock, Calculator, Wallet, Coins, AlertTriangle, RefreshCw, ClipboardList, FileText, RotateCcw, Globe } from "lucide-react"
import Link from "next/link"
import { createRealtime } from "@/lib/realtime"
import { getNetworkState } from "@/lib/network"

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
  const [pendingCount, setPendingCount] = useState(0)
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

  const fetchPendingCount = () => {
    api.getPendingOrders()
      .then((orders) => setPendingCount((orders || []).length))
      .catch(() => {})
  }

  useEffect(() => {
    setLoadingFetch(true)
    fetchRegister()
    fetchPendingCount()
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

  const handleSubmit = async () => {
    if (!register) return
    if (montoContado === "" || isNaN(Number(montoContado))) {
      setSubmitError("Debe ingresar el monto contado (dinero físico en caja).")
      return
    }
    setSubmitting(true)
    setSubmitError("")
    try {
      await api.closeRegister(register.id, {
        counted_cash: contadoNum,
        observations: observaciones.trim() || undefined,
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
      <div className="flex h-full w-full items-center justify-center bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          <p className="text-sm text-zinc-400">Consultando caja activa...</p>
        </div>
      </div>
    )
  }

  if (fetchError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-4">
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
    <div className="h-full w-full overflow-auto bg-zinc-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-3xl">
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

            {/* Resumen de reset */}
            <div className="bg-zinc-800/30 border border-zinc-700/50 rounded-xl px-4 py-3.5">
              <div className="flex items-start gap-2.5">
                <div className="shrink-0 mt-0.5">
                  <RotateCcw className="h-4 w-4 text-amber-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-amber-400">Reinicio automático del turno</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    Al cerrar la caja, {pendingCount > 0 ? `${pendingCount} pedido${pendingCount !== 1 ? "s" : ""} pendiente${pendingCount !== 1 ? "s" : ""} se finalizarán automáticamente` : "no hay pedidos pendientes"} y todas las mesas se liberarán para el próximo turno.
                  </p>
                </div>
              </div>
            </div>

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
                  onKeyDown={(e) => { if (e.key === 'Enter' && montoContado !== "" && !submitting) handleSubmit(); }}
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

        {/* Footer DOSBIT */}
        <div className="mt-8 border-t border-zinc-800 pt-6 pb-2">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <a href="https://wa.me/573024305243" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-zinc-500 hover:text-[#25D366] transition-colors group">
              <svg className="h-5 w-5 text-[#25D366] group-hover:scale-110 transition-transform" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              <span>302 430 5243</span>
            </a>
            <a href="https://wa.me/573161562302" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-zinc-500 hover:text-[#25D366] transition-colors group">
              <svg className="h-5 w-5 text-[#25D366] group-hover:scale-110 transition-transform" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              <span>316 156 2302</span>
            </a>
            <a href="https://pagina-about-restapro-x5xx.vercel.app/" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-300 transition-colors group">
              <Globe className="h-5 w-5 group-hover:scale-110 transition-transform" />
              <span>Sitio Web DOSBIT</span>
            </a>
          </div>
          <p className="text-center text-xs text-zinc-600 mt-3">Desarrollado por DOSBIT Ingeniería de Software</p>
        </div>
      </div>
    </div>
  )
}
