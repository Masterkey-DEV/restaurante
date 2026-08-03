"use client"

import { useEffect, useMemo, useState, useCallback } from "react"
import { DollarSign, ShoppingCart, Users, Loader2, AlertCircle, RefreshCw, Printer, Calendar, Ticket, Download } from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, todayLocal, localDayRange } from "@/lib/utils"
import { formatCOP } from "@/lib/format"
import { useReports } from "@/hooks/use-reports"
import { useAuth } from "@/components/auth-provider"
import { printReport } from "@/components/report-print"
import { apiOffline as api } from "@/lib/api-offline"
import type { RestaurantConfig } from "@/lib/types"
import { useRouter } from "next/navigation"
import {
  isTauri,
  printDailyReportNative,
  type DailyReportPayload,
} from "@/lib/tauri-print"
import { saveFileWithDialog } from "@/lib/tauri-export"

export default function ReportsPage() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [date, setDate] = useState<string>(todayLocal())
  const [exportMonth, setExportMonth] = useState<string>(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })
  const [exporting, setExporting] = useState(false)
  const [config, setConfig] = useState<Partial<RestaurantConfig> | null>(null)

  const isToday = date === todayLocal()
  // When viewing today, pass empty dates so backend uses cash register session start
  const { from, to } = useMemo(() => isToday ? { from: '', to: '' } : localDayRange(date), [date, isToday])
  const { sales, cashierReport, topProducts, dashboard, loading, error, refetch, formatCurrency } = useReports(from, to)

  useEffect(() => {
    if (!authLoading && user?.role !== "gerente") {
      router.replace("/cajero")
    }
  }, [user, authLoading, router])

  useEffect(() => {
    api.getConfig().then((c) => setConfig(c)).catch(() => {})
  }, [])

  if (authLoading || user?.role !== "gerente") {
    return (
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
      </div>
    )
  }

  const buildDailyPayload = useCallback((openingMap?: Record<string, number>, totalOpening?: number): DailyReportPayload | null => {
    if (!sales || !cashierReport) return null
    const displayTotal = dashboard?.totalSales ?? sales.total ?? 0
    const displayCount = dashboard?.orderCount ?? sales.count ?? 0
    const avgTicket = displayCount > 0 ? displayTotal / displayCount : 0
    const safeTop = topProducts.slice(0, 5).map((p: any) => {
      const prod = Array.isArray(p) && p.length > 1 ? p[1] : p
      return {
        name: String(prod?.name || "").slice(0, 20),
        quantity: Number(prod?.quantity || 0),
      }
    })
    const payment = dashboard?.paymentBreakdown
    const payload: DailyReportPayload = {
      date,
      total: Number(displayTotal || 0),
      count: Number(displayCount || 0),
      avg_ticket: avgTicket,
      cashiers: (cashierReport.cashiers || []).map((c) => ({
        name: String(c.name || ""),
        total: Number(c.total || 0),
        count: Number(c.count || 0),
        opening_amount: openingMap?.[c.user_id] || 0,
      })),
      top_products: safeTop,
      payment_breakdown: {
        cash: Number(payment?.cash || 0),
        card: Number(payment?.card || 0),
        transfer: Number(payment?.transfer || 0),
        other: Number(payment?.other || 0),
        tiquetera: Number(payment?.tiquetera || 0),
      },
      business_name: config?.business_name || "RestoPro",
      nit: config?.nit || "",
      opening_amount: totalOpening || 0,
    }
    console.log("[Reports] buildDailyPayload:", payload)
    return payload
  }, [sales, cashierReport, topProducts, dashboard, date, config])

  const handlePrint = useCallback(async () => {
    if (!sales || !cashierReport) return

    // Fetch registro de caja para obtener montos iniciales
    let openingMap: Record<string, number> = {}
    let totalOpening = 0
    try {
      // When viewing today, use the current register's opened_at as the date filter
      let fromForHistory = from
      let toForHistory = to
      if (isToday) {
        try {
          const currentReg = await api.getCurrentRegister()
          if (currentReg?.opened_at) {
            fromForHistory = currentReg.opened_at
            toForHistory = new Date().toISOString()
          }
        } catch { /* si falla, usa fechas vacías */ }
      }
      const registers = await api.getRegisterHistoryFiltered({ from: fromForHistory, to: toForHistory })
      if (Array.isArray(registers)) {
        for (const r of registers) {
          const uid = r.user_id || ''
          const amt = Number(r.initial_amount || 0)
          openingMap[uid] = (openingMap[uid] || 0) + amt
          totalOpening += amt
        }
      }
    } catch { /* si falla, opening sera 0 */ }

    if (isTauri()) {
      const payload = buildDailyPayload(openingMap, totalOpening)
      if (!payload) return
      if (payload.total === 0 && payload.count === 0) {
        toast.warning("No hay ventas para imprimir en la fecha seleccionada")
        return
      }
      toast.info(
        `Enviando a impresora: ${formatCOP(payload.total)} en ${payload.count} órdenes | ${payload.cashiers.length} cajeros | ${payload.top_products.length} productos`,
        { duration: 4000 }
      )
      console.log("[Reports] handlePrint Tauri payload:", payload)
      try {
        const result = await printDailyReportNative(payload)
        if (result.success) toast.success("Ticket impreso correctamente")
        else toast.warning(result.message)
      } catch (e: any) {
        toast.error(e.message || "Error al imprimir")
      }
      return
    }

    // Fallback navegador: ventana HTML con popup
    const browserTop = topProducts.map((p: any) => {
      const prod = Array.isArray(p) && p.length > 1 ? p[1] : p
      return { name: prod?.name, quantity: prod?.quantity }
    })
    console.log("[Reports] handlePrint browser data:", { date, total: sales.total, count: sales.count, cashiers: cashierReport.cashiers, topProducts: browserTop })
    printReport({
      date,
      total: sales.total,
      count: sales.count,
      cashiers: cashierReport.cashiers || [],
      topProducts: browserTop,
      paymentBreakdown: dashboard?.paymentBreakdown,
      config: config || undefined,
    })
  }, [sales, cashierReport, topProducts, dashboard, date, config, buildDailyPayload, from, to, isToday])

  const handlePrintTicket = useCallback(async () => {
    if (!isTauri()) {
      toast.error("Este botón solo funciona en la app de escritorio")
      return
    }
    const payload = buildDailyPayload()
    if (!payload) return
    if (payload.total === 0 && payload.count === 0) {
      toast.warning("No hay ventas para imprimir en la fecha seleccionada")
      return
    }
    toast.info(
      `Enviando a impresora: ${formatCOP(payload.total)} en ${payload.count} órdenes | ${payload.cashiers.length} cajeros | ${payload.top_products.length} productos`,
      { duration: 4000 }
    )
    console.log("[Reports] handlePrintTicket payload:", payload)
    try {
      const result = await printDailyReportNative(payload)
      if (result.success) toast.success("Ticket impreso correctamente")
      else toast.warning(result.message)
    } catch (e: any) {
      toast.error(e.message || "Error al imprimir ticket")
    }
  }, [buildDailyPayload])

  const handleExportExcel = useCallback(async () => {
    if (!exportMonth) return
    const [year, month] = exportMonth.split('-').map(Number)
    if (!year || !month) return
    setExporting(true)
    try {
      const blob = await api.getMonthlyExport(year, month)
      const filename = `reporte_${year}_${String(month).padStart(2, '0')}.xlsx`

      if (isTauri()) {
        const buffer = await blob.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        const savedPath = await saveFileWithDialog(bytes, filename)
        if (savedPath) {
          toast.success(`Reporte guardado en: ${savedPath}`)
        } else {
          toast.info('Exportación cancelada')
        }
      } else {
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        a.remove()
        window.URL.revokeObjectURL(url)
        toast.success('Reporte mensual descargado')
      }
    } catch (e: any) {
      toast.error(e.message || 'Error al exportar reporte')
    } finally {
      setExporting(false)
    }
  }, [exportMonth])

  const todayTotal = sales ? formatCurrency(sales.total) : "$0"
  const todayCount = sales?.count || 0

  return (
    <div className="h-full w-full overflow-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold">Reportes de Ventas</h1>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 px-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
          </div>
          <Button variant="outline" size="sm" onClick={refetch} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4 mr-1", loading && "animate-spin")} /> Actualizar
          </Button>
          <Button size="sm" onClick={handlePrint} disabled={!sales || !cashierReport || loading}>
            <Printer className="h-4 w-4 mr-1" /> Imprimir
          </Button>
          <Button variant="secondary" size="sm" onClick={handlePrintTicket} disabled={!sales || !cashierReport || loading}>
            <Printer className="h-4 w-4 mr-1" /> Ticket
          </Button>
          <div className="flex items-center gap-2 border-l pl-2 ml-1">
            <input
              type="month"
              value={exportMonth}
              onChange={(e) => setExportMonth(e.target.value)}
              className="h-9 px-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
            <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={exporting}>
              {exporting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}
              Excel
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ventas del Día</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayTotal}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Órdenes</CardTitle>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayCount}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ticket Promedio</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayCount > 0 ? formatCurrency(sales!.total / todayCount) : "$0"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Tiquetera</CardTitle>
            <Ticket className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-500">{sales?.tiqueteraCount || 0}</div>
            <p className="text-xs text-muted-foreground">{formatCurrency(sales?.tiqueteraTotal || 0)} consumidos</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cajeros Activos</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{cashierReport?.cashiers.length || 0}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Ventas por Cajero</CardTitle>
          </CardHeader>
          <CardContent>
            {!cashierReport || cashierReport.cashiers.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No hay ventas por cajero en esta fecha</p>
            ) : (
              <div className="space-y-3">
                {cashierReport.cashiers.map((c) => (
                  <div key={c.user_id} className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0">
                    <div>
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.count} órdenes</p>
                    </div>
                    <span className="font-bold">{formatCurrency(c.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Productos Vendidos</CardTitle>
          </CardHeader>
          <CardContent>
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Sin ventas en esta fecha</p>
            ) : (
              <div className="space-y-3">
                {topProducts.slice(0, 5).map((entry: any, i: number) => {
                  const prod = Array.isArray(entry) ? entry[1] : entry
                  return (
                    <div key={prod.id || i} className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0">
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">{i + 1}</span>
                        <span className="font-medium">{prod.name}</span>
                      </div>
                      <span className="font-semibold">{prod.quantity} vendidos</span>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Órdenes Recientes</CardTitle>
        </CardHeader>
        <CardContent>
          {!sales || sales.orders.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No hay órdenes en esta fecha</p>
          ) : (
            <div className="space-y-4">
              {sales.orders.slice(0, 10).map((order: any) => (
                <div key={order.id} className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-primary">#{order.id.slice(0, 6).toUpperCase()}</span>
                    <span className="text-muted-foreground">{order.tables?.table_number ? `Mesa ${order.tables.table_number}` : "Para llevar"}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-medium">{formatCurrency(Number(order.total))}</span>
                    <span className={cn("text-sm px-2 py-1 rounded",
                      order.status === "EN_PREPARACION" || order.status === "EN_COLA_COCINA"
                        ? "bg-orange-100 text-orange-600" : "bg-green-100 text-green-600")}>
                      {formatStatus(order.status)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function formatStatus(status: string): string {
  const map: Record<string, string> = {
    PAGADO: "Pagado",
    EN_COLA_COCINA: "En cocina",
    EN_PREPARACION: "En preparación",
    LISTO: "Listo",
    ENTREGADO: "Entregado",
    FINALIZADO: "Completado",
  }
  return map[status] || status
}
