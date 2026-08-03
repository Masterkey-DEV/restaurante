"use client"

import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import {
  LayoutDashboard, Utensils, UtensilsCrossed, Package, Table2, Users, Settings, ChefHat, BarChart3,
  Plus, Pencil, Trash2, Loader2, Search, AlertTriangle, DollarSign, ShoppingCart,
  TrendingUp, TrendingDown, Hash, CheckCircle2, XCircle, Clock, Eye, EyeOff, Ban, ChevronDown, ChevronUp,
  FileText, CreditCard, Calendar, PieChart, Activity, Layers,
  Receipt, ArrowDownToLine, ArrowUpFromLine, Printer, Ticket, ArrowUpDown, RefreshCw, Globe,
} from "lucide-react"
import { apiOffline as api, getActiveApiUrl } from "@/lib/api-offline"
import { cn, resolveImageUrl, todayLocal, localDayRange } from "@/lib/utils"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import type {
  Product, Category, Table as Mesa, AppUser, RestaurantConfig, RecipeIngredient, DashboardData, CashRegisterRecord,
} from "@/lib/types"
import { createRealtime } from "@/lib/realtime"
import { getNetworkState } from "@/lib/network"
import PrinterSelectModal from "@/components/printer-select-modal"
import {
  isTauri,
  getDefaultPrinter,
  printTestPage,
  syncKitchenPrinter,
  printDailyReportNative,
  printDailyReportTest,
  type DailyReportPayload,
} from "@/lib/tauri-print"
import { useReports } from "@/hooks/use-reports"

function formatCurrency(value: number) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value)
}

// ============================================================
// 1. DASHBOARD PRINCIPAL
// ============================================================
function DashboardPanel() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState(todayLocal())
  const realtimeRef = useRef<any>(null)

  const fetch = useCallback((date?: string) => {
    setLoading(true)
    setError(null)
    const d = date || todayLocal()
    const isToday = d === todayLocal()
    // When viewing today, pass empty dates so backend uses cash register session start
    const { from, to } = isToday ? { from: '', to: '' } : localDayRange(d)
    api.getDashboardAnalytics(from, to).then(setData).catch((e) => setError(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    fetch(selectedDate)
    let mounted = true
    const initRealtime = async () => {
      try {
        const { mode } = getNetworkState()
        const realtime = await createRealtime(mode)
        if (!mounted) return
        const res = await realtime.subscribe("admin:dashboard")
        if (res.ok) {
          realtime.on("data_changed", () => {
            if (mounted) fetch(selectedDate)
          })
          realtimeRef.current = realtime
        }
      } catch {}
    }
    initRealtime()
    return () => {
      mounted = false
      if (realtimeRef.current) {
        realtimeRef.current.disconnect()
        realtimeRef.current = null
      }
    }
  }, [fetch, selectedDate])

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
  if (error) return (
    <div className="text-center py-10">
      <p className="text-destructive font-medium mb-2">Error al cargar dashboard</p>
      <p className="text-sm text-muted-foreground mb-4">{error}</p>
      <Button variant="outline" size="sm" onClick={() => fetch(selectedDate)}>Reintentar</Button>
    </div>
  )
  if (!data) return <p className="text-center text-muted-foreground py-10">Error al cargar dashboard</p>

  const tablePct = data.totalTables > 0 ? Math.round((data.occupiedTables / data.totalTables) * 100) : 0
  const trends = data.trends
  const payment = data.paymentBreakdown

  const TrendBadge = ({ trend }: { trend?: { current: number; previous: number; change_pct: number; direction: string } }) => {
    if (!trend) return null
    return (
      <div className={cn("flex items-center gap-0.5 text-xs font-medium",
        trend.direction === 'up' ? "text-green-600" : trend.direction === 'down' ? "text-red-600" : "text-muted-foreground")}>
        {trend.direction === 'up' ? <TrendingUp className="h-3 w-3" /> : trend.direction === 'down' ? <TrendingDown className="h-3 w-3" /> : null}
        {trend.change_pct !== 0 ? `${trend.change_pct > 0 ? '+' : ''}${trend.change_pct}%` : '—'}
      </div>
    )
  }

  const quickDates = [
    { label: "Hoy", value: todayLocal() },
    { label: "Ayer", value: new Date(Date.now() - 86400000).toLocaleDateString('en-CA') },
    { label: "Anteayer", value: new Date(Date.now() - 2 * 86400000).toLocaleDateString('en-CA') },
  ]

  return (
    <div className="space-y-6">
      {/* Date selector */}
      <div className="flex items-center gap-2 flex-wrap">
        <Calendar className="h-4 w-4 text-muted-foreground" />
        <input
          type="date"
          value={selectedDate}
          onChange={(e) => { setSelectedDate(e.target.value); fetch(e.target.value) }}
          className="h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
        />
        {quickDates.map((qd) => (
          <button key={qd.value} onClick={() => { setSelectedDate(qd.value); fetch(qd.value) }}
            className={cn("px-3 py-1 text-xs rounded-full transition-colors",
              selectedDate === qd.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground")}>
            {qd.label}
          </button>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card title="Total facturado hoy (todos los métodos de pago, sin tiquetera). Debe coincidir con Ventas del Turno del cajero.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Ventas del Día</CardTitle></CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-green-600">{formatCurrency(data.totalSales)}</div>
            {trends && <TrendBadge trend={trends.sales} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Pedidos</CardTitle></CardHeader>
          <CardContent>
            <div className="text-xl font-bold flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-primary" />{data.orderCount}</div>
            {trends && <TrendBadge trend={trends.orders} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Ticket Promedio</CardTitle></CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatCurrency(data.orderCount > 0 ? data.totalSales / data.orderCount : 0)}</div>
            {trends && <TrendBadge trend={trends.avgTicket} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Almuerzos Tiquetera</CardTitle></CardHeader>
          <CardContent>
            <div className="text-xl font-bold flex items-center gap-2 text-amber-500">
              <Ticket className="h-4 w-4" />
              {data.tiqueteraOrders || 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">{formatCurrency(data.tiqueteraTotal || 0)} consumidos</p>
          </CardContent>
        </Card>
        <Card title="Ventas del Día menos Costo de Ventas. Es la ganancia bruta, no el total vendido.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Margen Bruto $</CardTitle></CardHeader>
          <CardContent>
            <div className={cn("text-xl font-bold",
              data.totalSales - (data.costOfSales || 0) >= 0 ? "text-green-600" : "text-red-600"
            )}>
              {formatCurrency(data.totalSales - (data.costOfSales || 0))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Mesas Ocupadas</CardTitle></CardHeader>
          <CardContent>
            <div className="text-xl font-bold flex items-center gap-2">
              <span className="text-orange-500">{data.occupiedTables}</span>
              <span className="text-sm text-muted-foreground">/ {data.totalTables}</span>
              <span className="text-xs text-muted-foreground">({tablePct}%)</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Mesas Libres</CardTitle></CardHeader>
          <CardContent><div className="text-xl font-bold text-green-500">{data.freeTables}</div></CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Payment method breakdown */}
        <Card title="Desglose por método de pago. El Total Pagos (sin tiquetera) ya excluye el vuelto, por lo que debe ser igual a Ventas del Día.">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-muted-foreground" />
              Ventas por Método de Pago
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!payment || (payment.cash === 0 && payment.card === 0 && payment.transfer === 0 && payment.other === 0 && payment.tiquetera === 0) ? (
              <p className="text-sm text-muted-foreground text-center py-8">Sin datos de pago</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm border-b border-border pb-2 mb-2" title="Suma de todos los pagos (sin tiquetera). Ahora ya excluye el vuelto/cambio, por eso debe coincidir con Ventas del Día.">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-primary" />
                  <span className="flex-1 font-semibold">Total Pagos</span>
                  <span className="font-semibold tabular-nums">{formatCurrency(payment.total || 0)}</span>
                  <span className="text-muted-foreground text-xs tabular-nums w-10 text-right">100%</span>
                </div>
                {[
                  { label: "Efectivo", value: payment.cash, color: "bg-green-500" },
                  { label: "Tarjeta", value: payment.card, color: "bg-blue-500" },
                  { label: "Transferencia", value: payment.transfer, color: "bg-purple-500" },
                  { label: "Otros", value: payment.other, color: "bg-orange-500" },
                  { label: "Tiquetera", value: payment.tiquetera, color: "bg-amber-500" },
                ].filter((pm) => pm.value > 0).map((pm) => {
                  const totalPayments = payment.total || (payment.cash + payment.card + payment.transfer + payment.other)
                  const pct = totalPayments > 0 ? (pm.value / totalPayments) * 100 : 0
                  return (
                    <div key={pm.label} className="flex items-center gap-2 text-sm" title={pm.label === "Efectivo" ? "Solo pagos en efectivo (sin contar el vuelto devuelto)." : undefined}>
                      <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", pm.color)} />
                      <span className="flex-1">{pm.label}</span>
                      <span className="font-medium tabular-nums">{formatCurrency(pm.value)}</span>
                      <span className="text-muted-foreground text-xs tabular-nums w-10 text-right">{Math.round(pct)}%</span>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Additional KPIs row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card title="Costo de los ingredientes/productos vendidos hoy. Resta del total para obtener el margen.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Costo de Ventas</CardTitle></CardHeader>
          <CardContent>
            <div className={cn("text-lg font-bold", (data.costOfSales || 0) > 0 ? "text-amber-600" : "text-muted-foreground")}>
              {formatCurrency(data.costOfSales || 0)}
            </div>
          </CardContent>
        </Card>
        <Card title="Porcentaje de margen: (Ventas − Costo) / Ventas × 100.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Margen Bruto</CardTitle></CardHeader>
          <CardContent>
            <div className={cn("text-lg font-bold",
              data.totalSales > 0
                ? (1 - (data.costOfSales || 0) / data.totalSales) * 100 >= 50
                  ? "text-green-600"
                  : (1 - (data.costOfSales || 0) / data.totalSales) * 100 >= 30
                    ? "text-amber-600"
                    : "text-red-600"
                : "text-muted-foreground"
            )}>
              {data.totalSales > 0 ? `${Math.round((1 - (data.costOfSales || 0) / data.totalSales) * 100)}%` : "—"}
            </div>
          </CardContent>
        </Card>
        <Card title="Ingresos registrados manualmente en la caja (no provienen de ventas).">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Ingresos Manuales</CardTitle></CardHeader>
          <CardContent><div className="text-lg font-bold text-blue-600">{formatCurrency(data.totalManualIncome)}</div></CardContent>
        </Card>
        <Card title="Egresos o retiros de caja registrados manualmente.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Egresos</CardTitle></CardHeader>
          <CardContent><div className="text-lg font-bold text-red-600">{formatCurrency(data.totalExpenses)}</div></CardContent>
        </Card>
        <Card title="Margen Bruto − Egresos + Ingresos Manuales. Es la ganancia neta final del día.">
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Resultado Neto</CardTitle></CardHeader>
          <CardContent>
            <div className={cn("text-lg font-bold",
              data.totalSales - (data.costOfSales || 0) - data.totalExpenses + data.totalManualIncome >= 0 ? "text-green-600" : "text-red-600"
            )}>
              {formatCurrency(data.totalSales - (data.costOfSales || 0) - data.totalExpenses + data.totalManualIncome)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Cajas Abiertas</CardTitle></CardHeader>
          <CardContent>
            <div className="text-lg font-bold flex items-center gap-2">
              <span>{data.openRegisters || 0}</span>
              {(data.openRegistersStale || 0) > 0 && (
                <Badge variant="outline" className="text-xs text-amber-400 border-amber-500/30">{data.openRegistersStale} vencida(s)</Badge>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alerts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" /> Alertas de Stock
            </CardTitle>
            <Badge variant={data.lowStock.length > 0 ? "destructive" : "secondary"}>{data.lowStock.length}</Badge>
          </CardHeader>
          <CardContent>
            {data.lowStock.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">Sin alertas de stock bajo</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {data.lowStock.map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between text-sm py-1 border-b last:border-0">
                    <span className="font-medium">{item.products?.name || "Producto"}</span>
                    <span className="text-destructive font-medium">{Number(item.stock_current)} / {Number(item.stock_minimum)} {item.unit_of_measure}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <FileText className="h-4 w-4 text-orange-500" /> Facturas Pendientes
            </CardTitle>
            <Badge variant={data.pendingInvoices.length > 0 ? "outline" : "secondary"}>{data.pendingInvoices.length}</Badge>
          </CardHeader>
          <CardContent>
            {data.pendingInvoices.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">Sin facturas pendientes</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {data.pendingInvoices.map((inv: any) => (
                  <div key={inv.id} className="flex items-center justify-between text-sm py-1 border-b last:border-0">
                    <span className="font-medium">{inv.invoice_number}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">{formatCurrency(Number(inv.total))}</span>
                      <Badge variant={inv.status === "rechazada" ? "destructive" : "secondary"} className="text-xs">
                        {inv.status === "rechazada" ? "Rechazada" : "Pendiente"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Button variant="outline" size="sm" onClick={() => fetch(selectedDate)}><Loader2 className="h-3 w-3 mr-1" /> Actualizar</Button>

      {/* ── Footer de Contacto DOSBIT ── */}
      <div className="mt-8 border-t border-border pt-6 pb-2">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
          <a href="https://wa.me/573024305243" target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-[#25D366] transition-colors group">
            <svg className="h-5 w-5 text-[#25D366] group-hover:scale-110 transition-transform" viewBox="0 0 24 24" fill="currentColor">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
            </svg>
            <span>302 430 5243</span>
          </a>
          <a href="https://wa.me/573161562302" target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-[#25D366] transition-colors group">
            <svg className="h-5 w-5 text-[#25D366] group-hover:scale-110 transition-transform" viewBox="0 0 24 24" fill="currentColor">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
            </svg>
            <span>316 156 2302</span>
          </a>
          <a href="https://pagina-about-restapro-x5xx.vercel.app/" target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors group">
            <Globe className="h-5 w-5 group-hover:scale-110 transition-transform" />
            <span>Sitio Web DOSBIT</span>
          </a>
        </div>
        <p className="text-center text-xs text-muted-foreground mt-3">Desarrollado por DOSBIT Ingeniería de Software</p>
      </div>
    </div>
  )
}

// ============================================================
// 2. PRODUCTOS
// ============================================================
function ProductosPanel() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: "", price: "", code: "", category_id: "", description: "", image_url: "", image_path: "", iva_percentage: "19" })
  const [sinIva, setSinIva] = useState(false)
  const [configIva, setConfigIva] = useState(19)
  const [uploadingImage, setUploadingImage] = useState(false)

  // Category management state
  const [catOpen, setCatOpen] = useState(false)
  const [catEditing, setCatEditing] = useState<Category | null>(null)
  const [catSaving, setCatSaving] = useState(false)
  const [catForm, setCatForm] = useState({ name: "", description: "" })

  const loadCategories = () => api.getCategories().then((c) => setCategories(c.data)).catch(() => {})
  const loadProducts = () => api.getProducts().then((p) => setProducts(p.data)).catch(() => {})

  useEffect(() => {
    Promise.all([api.getProducts(), api.getCategories(), api.getConfig().catch(() => null)])
      .then(([p, c, cfg]) => {
        setProducts(p.data)
        setCategories(c.data)
        if (cfg?.iva_percentage) setConfigIva(cfg.iva_percentage)
      })
      .catch(() => {}).finally(() => setLoading(false))
  }, [])

  const openCreate = () => {
    setEditing(null)
    setForm({ name: "", price: "", code: `P-${Date.now()}`, category_id: categories[0]?.id || "", description: "", image_url: "", image_path: "", iva_percentage: String(configIva) })
    setSinIva(false)
    setOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    setForm({
      name: p.name, price: String(p.price), code: p.code, category_id: p.category_id,
      description: p.description || "", image_url: p.image_url || "", image_path: p.image_path || "",
      iva_percentage: String(p.iva_percentage ?? configIva),
    })
    setSinIva((p.iva_percentage ?? configIva) === 0)
    setOpen(true)
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
        const res = await fetch(`${getActiveApiUrl()}/upload/product-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}` },
        body: fd,
      })
      if (!res.ok) throw new Error('Error subiendo imagen')
      const data = await res.json()
      setForm((f) => ({ ...f, image_url: data.url, image_path: data.url }))
      toast.success('Imagen subida')
    } catch (err: any) {
      toast.error(err.message || 'Error subiendo imagen')
    } finally {
      setUploadingImage(false)
    }
  }

  const handleSave = async () => {
    if (!form.name.trim() || !form.price) return
    const price = Number(form.price)
    if (isNaN(price) || price < 0) {
      toast.error("El precio no puede ser negativo")
      return
    }
    setSaving(true)
    try {
      const payload: Record<string, any> = {
        name: form.name, price, code: form.code,
        category_id: form.category_id || null,
        description: form.description || null,
        image_url: form.image_url || null,
        image_path: form.image_path || null,
        iva_percentage: 0,
      }
      if (editing) {
        const updated = await api.updateProduct(editing.id, payload)
        setProducts((prev) => prev.map((p) => (p.id === editing.id ? { ...p, ...updated } : p)))
      } else {
        const created = await api.createProduct(payload)
        setProducts((prev) => [created, ...prev])
      }
      setOpen(false)
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("¿Desactivar este producto?")) return
    try { await api.deleteProduct(id); setProducts((prev) => prev.filter((p) => p.id !== id)) }
    catch (e: any) { toast.error(e.message || "Error") }
  }

  // Category handlers
  const openCreateCat = () => {
    setCatEditing(null)
    setCatForm({ name: "", description: "" })
    setCatOpen(true)
  }

  const openEditCat = (c: Category) => {
    setCatEditing(c)
    setCatForm({ name: c.name, description: c.description || "" })
    setCatOpen(true)
  }

  const handleSaveCat = async () => {
    if (!catForm.name.trim()) return
    setCatSaving(true)
    try {
      const payload = { name: catForm.name.trim(), description: catForm.description.trim() || undefined }
      if (catEditing) {
        await api.updateCategory(catEditing.id, payload)
      } else {
        await api.createCategory(payload)
      }
      await loadCategories()
      setCatOpen(false)
    } catch (e: any) { alert(e.message) }
    finally { setCatSaving(false) }
  }

  const handleDeleteCat = async (id: string) => {
    if (!confirm("¿Eliminar esta categoría? Todos los productos asociados serán eliminados permanentemente.")) return
    try {
      await api.deleteCategory(id)
      await loadCategories()
      await loadProducts()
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
        <div className="flex gap-2">
          <Button variant="outline" onClick={openCreateCat}><Pencil className="h-4 w-4 mr-2" />Gestionar Categorías</Button>
          <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Nuevo Producto</Button>
        </div>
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

      {/* Product Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar Producto" : "Nuevo Producto"}</DialogTitle>
            <DialogDescription>Completa los datos del producto.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <Label className="space-y-1 text-sm"><span>Nombre *</span>
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Código</span>
                <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} />
              </Label>
            </div>
            <Label className="space-y-1 text-sm"><span>Precio *</span>
              <Input type="number" min={0} value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Categoría</span>
              <select value={form.category_id} onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                className="w-full h-9 px-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary/50">
                <option value="">Sin categoría</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Label>
            <Label className="space-y-1 text-sm"><span>Descripción</span>
              <Input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Imagen del producto</span>
              <div className="flex items-center gap-2">
                {(form.image_url || form.image_path) && (
                  <img src={resolveImageUrl(form.image_url || form.image_path)} alt="preview" className="h-16 w-24 rounded object-cover border aspect-[4/3]" />
                )}
                <Input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploadingImage} />
              </div>
            </Label>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
            <Button type="submit" disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : editing ? "Guardar cambios" : "Crear producto"}
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Category Management Dialog */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Gestionar Categorías</DialogTitle>
            <DialogDescription>Crea, edita o elimina categorías de productos.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{categories.length} categorías</span>
              <Button size="sm" onClick={openCreateCat}><Plus className="h-4 w-4 mr-1" />Nueva Categoría</Button>
            </div>
            <div className="bg-card rounded-lg border overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full">
                <thead><tr className="border-b">
                  <th className="text-left p-2 text-sm font-medium text-muted-foreground">Nombre</th>
                  <th className="text-left p-2 text-sm font-medium text-muted-foreground">Descripción</th>
                  <th className="text-center p-2 text-sm font-medium text-muted-foreground">Acción</th>
                </tr></thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr><td colSpan={3} className="p-6 text-center text-muted-foreground">Sin categorías</td></tr>
                  ) : categories.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="p-2 text-sm font-medium">{c.name}</td>
                      <td className="p-2 text-sm text-muted-foreground">{c.description || "—"}</td>
                      <td className="p-2 text-center space-x-1">
                        <Button variant="ghost" size="icon" onClick={() => openEditCat(c)}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDeleteCat(c.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Category Edit/Create Form */}
          {(catEditing || catForm.name || catOpen) && (
            <div className="border-t pt-3 mt-1 space-y-3">
              <p className="text-sm font-medium">{catEditing ? "Editar Categoría" : "Nueva Categoría"}</p>
               <form onSubmit={(e) => { e.preventDefault(); handleSaveCat(); }}>
                <Label className="space-y-1 text-sm"><span>Nombre *</span>
                  <Input value={catForm.name} onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))} />
                </Label>
                <Label className="space-y-1 text-sm"><span>Descripción</span>
                  <Input value={catForm.description} onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))} />
                </Label>
                <div className="flex justify-end gap-2 mt-2">
                  <Button variant="outline" size="sm" type="button" onClick={() => { setCatEditing(null); setCatForm({ name: "", description: "" }) }}>
                    Cancelar
                  </Button>
                  <Button size="sm" type="submit" disabled={catSaving}>
                    {catSaving ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />Guardando...</> : catEditing ? "Guardar cambios" : "Crear categoría"}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ============================================================
// 3. INVENTARIO
// ============================================================
function InventarioPanel({ setTab }: { setTab?: (tab: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [suppliers, setSuppliers] = useState<any[]>([])
  const [movements, setMovements] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [movementsLoading, setMovementsLoading] = useState(false)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ stock_current: "", stock_minimum: "", cost: "", unit_of_measure: "" })
  const [createForm, setCreateForm] = useState({ product_id: "", stock_current: "0", stock_minimum: "0", cost: "0", unit_of_measure: "unidad", supplier_id: "" })
  const [movementOpen, setMovementOpen] = useState(false)
  const [movementItem, setMovementItem] = useState<any>(null)
  const [movementForm, setMovementForm] = useState({ type: "compra", quantity: "", observation: "" })

  const loadData = async () => {
    setLoading(true)
    setMovementsLoading(true)
    try {
      const [inv, prods, sups, movs] = await Promise.all([api.getInventory(), api.getProducts(), api.getSuppliers(), api.getMovements()])
      setItems(inv)
      setProducts(prods.data || [])
      setSuppliers(sups || [])
      setMovements(movs.data || [])
    } catch (e: any) { toast.error(e.message || "Error al cargar inventario") }
    finally { setLoading(false); setMovementsLoading(false) }
  }

  useEffect(() => { loadData() }, [])

  const openEdit = (item: any) => {
    setEditing(item)
    setForm({
      stock_current: String(item.stock_current || 0), stock_minimum: String(item.stock_minimum || 0),
      cost: String(item.cost || 0), unit_of_measure: item.unit_of_measure || "unidad",
    })
    setOpen(true)
  }

  const handleSave = async () => {
    if (!editing) return
    setSaving(true)
    try {
      const updated = await api.updateInventory(editing.id, {
        stock_current: Number(form.stock_current), stock_minimum: Number(form.stock_minimum),
        cost: Number(form.cost), unit_of_measure: form.unit_of_measure,
      })
      setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, ...updated } : i)))
      setOpen(false)
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const openCreate = () => {
    setCreateForm({
      product_id: "",
      stock_current: "0",
      stock_minimum: "0",
      cost: "0",
      unit_of_measure: "unidad",
      supplier_id: "",
    })
    setCreateOpen(true)
  }

  const handleCreate = async () => {
    if (!createForm.product_id) return
    setSaving(true)
    try {
      const created = await api.createInventory({
        product_id: createForm.product_id,
        stock_current: Number(createForm.stock_current),
        stock_minimum: Number(createForm.stock_minimum),
        cost: Number(createForm.cost),
        unit_of_measure: createForm.unit_of_measure || "unidad",
        supplier_id: createForm.supplier_id || undefined,
      })
      setItems((prev) => [...prev, created])
      setCreateOpen(false)
      toast.success("Producto agregado al inventario")
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const openMovement = (item: any) => {
    setMovementItem(item)
    setMovementForm({ type: "compra", quantity: "", observation: "" })
    setMovementOpen(true)
  }

  const handleMovement = async () => {
    if (!movementItem) return
    const qty = Number(movementForm.quantity)
    if (!qty || qty <= 0) {
      toast.error("La cantidad debe ser mayor a cero")
      return
    }
    setSaving(true)
    try {
      await api.createMovement({
        product_id: movementItem.product_id,
        movement_type: movementForm.type,
        quantity: qty,
        observation: movementForm.observation || undefined,
      })
      toast.success("Movimiento registrado")
      setMovementOpen(false)
      await loadData()
    } catch (e: any) { toast.error(e.message || "Error al registrar movimiento") }
    finally { setSaving(false) }
  }

  const filtered = items.filter((i) =>
    (i.products?.name || "").toLowerCase().includes(search.toLowerCase())
  )

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-4">
        <Input placeholder="Buscar en inventario..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4 mr-1", loading && "animate-spin")} />Refrescar
          </Button>
          <span className="text-sm text-muted-foreground">{items.length} insumos</span>
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4 mr-1" />Agregar a inventario</Button>
        </div>
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Insumo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Stock</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Consumido</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Mínimo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Costo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">U. Medida</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Sin inventario</td></tr>
            ) : filtered.map((item) => {
              const isLow = Number(item.stock_current) <= Number(item.stock_minimum)
              return (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{item.products?.name || "—"}</td>
                  <td className={cn("p-3 text-center font-medium", isLow ? "text-destructive" : "")}>
                    {isLow && <AlertTriangle className="h-3 w-3 inline mr-1" />}{item.stock_current}
                  </td>
                  <td className="p-3 text-center text-muted-foreground">{item.consumed ?? 0}</td>
                  <td className="p-3 text-center text-muted-foreground">{item.stock_minimum}</td>
                  <td className="p-3 text-center">{formatCurrency(Number(item.cost))}</td>
                  <td className="p-3 text-center text-muted-foreground">{item.unit_of_measure}</td>
                  <td className="p-3 text-center">
                    <Button variant="ghost" size="icon" title="Registrar movimiento" onClick={() => openMovement(item)}><ArrowUpDown className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" title="Editar" onClick={() => openEdit(item)}><Pencil className="h-4 w-4" /></Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="bg-card rounded-lg border overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b">
          <h3 className="text-sm font-medium">Historial de movimientos</h3>
          {movementsLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
        {movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No hay movimientos registrados</div>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full">
              <thead className="bg-muted/50 sticky top-0"><tr className="border-b">
                <th className="text-left p-3 text-xs font-medium text-muted-foreground">Fecha</th>
                <th className="text-left p-3 text-xs font-medium text-muted-foreground">Producto</th>
                <th className="text-left p-3 text-xs font-medium text-muted-foreground">Tipo</th>
                <th className="text-center p-3 text-xs font-medium text-muted-foreground">Cantidad</th>
                <th className="text-center p-3 text-xs font-medium text-muted-foreground">Stock</th>
                <th className="text-left p-3 text-xs font-medium text-muted-foreground">Observación</th>
              </tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="p-3 text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="p-3 text-xs">{m.product_name || m.products?.name || "—"}</td>
                    <td className="p-3 text-xs">
                      <Badge variant={m.movement_type === "compra" ? "default" : m.movement_type === "venta" ? "destructive" : "outline"} className="text-[10px]">
                        {m.movement_type === "compra" ? "Compra" : m.movement_type === "venta" ? "Venta" : "Ajuste"}
                      </Badge>
                    </td>
                    <td className="p-3 text-center text-xs">{m.quantity}</td>
                    <td className="p-3 text-center text-xs text-muted-foreground">{m.stock_before} → {m.stock_after}</td>
                    <td className="p-3 text-xs text-muted-foreground">{m.observation || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
            <DialogHeader>
              <DialogTitle>Editar Inventario</DialogTitle>
              <DialogDescription>{editing?.products?.name || ""}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 mt-2">
              <Label className="space-y-1 text-sm"><span>Stock actual</span>
                <Input type="number" value={form.stock_current} onChange={(e) => setForm((f) => ({ ...f, stock_current: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Stock mínimo</span>
                <Input type="number" value={form.stock_minimum} onChange={(e) => setForm((f) => ({ ...f, stock_minimum: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Costo</span>
                <Input type="number" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Unidad de medida</span>
                <Input value={form.unit_of_measure} onChange={(e) => setForm((f) => ({ ...f, unit_of_measure: e.target.value }))} />
              </Label>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={saving}>
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleCreate(); }}>
            <DialogHeader>
              <DialogTitle>Agregar producto a inventario</DialogTitle>
              <DialogDescription>Selecciona un producto que aún no tenga control de stock.</DialogDescription>
            </DialogHeader>
          <div className="grid gap-3 mt-2">
            <Label className="space-y-1 text-sm"><span>Producto</span>
              {(() => {
                const productInventoryMap = new Map(products.map((p) => [p.id, items.find((i) => i.product_id === p.id)]))
                const availableCount = Array.from(productInventoryMap.values()).filter((i) => !i).length
                if (products.length === 0) {
                  return (
                    <div className="rounded-lg border border-dashed p-4 text-center space-y-2">
                      <p className="text-sm text-muted-foreground">No tienes productos creados.</p>
                      <Button variant="outline" size="sm" onClick={() => { setCreateOpen(false); setTab?.("productos") }}>Ir a Productos</Button>
                    </div>
                  )
                }
                if (availableCount === 0) {
                  return (
                    <div className="rounded-lg border border-dashed p-4 text-center space-y-2">
                      <p className="text-sm text-muted-foreground mb-1">Todos los productos ({products.length}) ya tienen inventario.</p>
                      <p className="text-xs text-muted-foreground">Crea un producto nuevo para agregarlo al inventario.</p>
                      <Button variant="outline" size="sm" onClick={() => { setCreateOpen(false); setTab?.("productos") }}>Ir a Productos</Button>
                    </div>
                  )
                }
                return (
                  <>
                    <p className="text-xs text-muted-foreground">{availableCount} disponible{availableCount !== 1 ? "s" : ""} de {products.length} productos</p>
                    <Select value={createForm.product_id} onValueChange={(v) => setCreateForm((f) => ({ ...f, product_id: v }))}>
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar producto" />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => {
                          const existing = productInventoryMap.get(p.id)
                          return existing ? (
                            <SelectItem key={p.id} value={p.id} disabled className="opacity-50 cursor-not-allowed">
                              <span className="line-through">{p.name}</span>
                              <span className="ml-2 text-xs text-muted-foreground">(Ya en inventario)</span>
                            </SelectItem>
                          ) : (
                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </>
                )
              })()}
            </Label>
            <Label className="space-y-1 text-sm"><span>Stock actual</span>
              <Input type="number" value={createForm.stock_current} onChange={(e) => setCreateForm((f) => ({ ...f, stock_current: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Stock mínimo</span>
              <Input type="number" value={createForm.stock_minimum} onChange={(e) => setCreateForm((f) => ({ ...f, stock_minimum: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Costo</span>
              <Input type="number" value={createForm.cost} onChange={(e) => setCreateForm((f) => ({ ...f, cost: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Unidad de medida</span>
              <Input value={createForm.unit_of_measure} onChange={(e) => setCreateForm((f) => ({ ...f, unit_of_measure: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Proveedor (opcional)</span>
              <Select value={createForm.supplier_id || "__none__"} onValueChange={(v) => setCreateForm((f) => ({ ...f, supplier_id: v === "__none__" ? "" : v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar proveedor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Ninguno</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Label>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
            <Button type="submit" disabled={saving || !createForm.product_id}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Agregar"}
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={movementOpen} onOpenChange={setMovementOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleMovement(); }}>
            <DialogHeader>
              <DialogTitle>Registrar movimiento</DialogTitle>
              <DialogDescription>{movementItem?.products?.name || ""} — Stock actual: {movementItem?.stock_current || 0} {movementItem?.unit_of_measure || ""}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 mt-2">
              <Label className="space-y-1 text-sm"><span>Tipo de movimiento</span>
                <Select value={movementForm.type} onValueChange={(v) => setMovementForm((f) => ({ ...f, type: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="compra">Compra / Entrada</SelectItem>
                    <SelectItem value="salida">Salida</SelectItem>
                    <SelectItem value="ajuste">Ajuste</SelectItem>
                  </SelectContent>
                </Select>
              </Label>
              <Label className="space-y-1 text-sm"><span>Cantidad</span>
                <Input type="number" min="0" step="0.01" value={movementForm.quantity} onChange={(e) => setMovementForm((f) => ({ ...f, quantity: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Observación (opcional)</span>
                <Input value={movementForm.observation} onChange={(e) => setMovementForm((f) => ({ ...f, observation: e.target.value }))} placeholder="Ej: Compra semanal, merma, ajuste físico..." />
              </Label>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={saving || !movementForm.quantity || Number(movementForm.quantity) <= 0}>
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Registrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ============================================================
// 4. RECETAS (Vinculación Insumo-Producto)
// ============================================================
function RecetasPanel() {
  const [products, setProducts] = useState<Product[]>([])
  const [inventory, setInventory] = useState<any[]>([])
  const [recipes, setRecipes] = useState<RecipeIngredient[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedProduct, setSelectedProduct] = useState<string>("")
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ product_id: "", inventory_id: "", quantity: "", unit_of_measure: "unidad" })

  const fetchData = async () => {
    setLoading(true)
    try {
      const [p, inv, rec] = await Promise.all([api.getProducts(), api.getInventory(), api.getRecipes()])
      setProducts(p.data); setInventory(inv); setRecipes(rec)
    } catch (_) {}
    finally { setLoading(false) }
  }

  useEffect(() => { fetchData() }, [])

  const productRecipes = recipes.filter((r) => !selectedProduct || r.product_id === selectedProduct)

  const openAdd = () => {
    setForm({ product_id: selectedProduct || products[0]?.id || "", inventory_id: inventory[0]?.id || "", quantity: "1", unit_of_measure: "unidad" })
    setOpen(true)
  }

  const handleSave = async () => {
    if (!form.product_id || !form.inventory_id || !form.quantity) return
    setSaving(true)
    try {
      await api.createRecipe({
        product_id: form.product_id, inventory_id: form.inventory_id,
        quantity: Number(form.quantity), unit_of_measure: form.unit_of_measure,
      })
      await fetchData()
      setOpen(false)
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar este ingrediente de la receta?")) return
    try { await api.deleteRecipe(id); setRecipes((prev) => prev.filter((r) => r.id !== id)) }
    catch (e: any) { toast.error(e.message || "Error") }
  }

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Filtrar por plato:</span>
          <select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}
            className="h-9 px-2 rounded-lg border border-border bg-background text-sm max-w-xs">
            <option value="">Todos los productos</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <Button onClick={openAdd}><Plus className="h-4 w-4 mr-2" />Agregar Insumo a Plato</Button>
      </div>

      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Plato</th>
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Insumo</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Cantidad</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">U. Medida</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Stock Actual</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {productRecipes.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">
                {selectedProduct ? "Este plato no tiene insumos vinculados" : "Sin recetas registradas"}
              </td></tr>
            ) : productRecipes.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-3 font-medium">{r.products?.name || "—"}</td>
                <td className="p-3">{r.inventory?.products?.name || "—"}</td>
                <td className="p-3 text-center font-medium">{Number(r.quantity)}</td>
                <td className="p-3 text-center text-muted-foreground">{r.unit_of_measure}</td>
                <td className="p-3 text-center">
                  <span className={cn("font-medium", Number(r.inventory?.stock_current || 0) <= 0 ? "text-destructive" : "text-green-600")}>
                    {Number(r.inventory?.stock_current || 0)}
                  </span>
                </td>
                <td className="p-3 text-center">
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(r.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
            <DialogHeader>
              <DialogTitle>Vincular Insumo a Plato</DialogTitle>
              <DialogDescription>Define qué insumo gasta este plato al venderse.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 mt-2">
              <Label className="space-y-1 text-sm"><span>Plato</span>
                <select value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                  className="w-full h-9 px-2 rounded-lg border border-border bg-background text-sm">
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Label>
              <Label className="space-y-1 text-sm"><span>Insumo</span>
                <select value={form.inventory_id} onChange={(e) => setForm((f) => ({ ...f, inventory_id: e.target.value }))}
                  className="w-full h-9 px-2 rounded-lg border border-border bg-background text-sm">
                  {inventory.map((i) => <option key={i.id} value={i.id}>{i.products?.name || "—"} (Stock: {i.stock_current})</option>)}
                </select>
              </Label>
              <div className="grid grid-cols-2 gap-3">
                <Label className="space-y-1 text-sm"><span>Cantidad *</span>
                  <Input type="number" step="0.01" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
                </Label>
                <Label className="space-y-1 text-sm"><span>Unidad</span>
                  <Input value={form.unit_of_measure} onChange={(e) => setForm((f) => ({ ...f, unit_of_measure: e.target.value }))} />
                </Label>
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={saving}>
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Vincular"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ============================================================
// 5. MESAS
// ============================================================
function MesasPanel() {
  const [tables, setTables] = useState<Mesa[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Mesa | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ table_number: "", capacity: "" })

  useEffect(() => {
    api.getTables().then((res) => setTables(res.data)).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const openCreate = () => {
    setEditing(null); setForm({ table_number: String(tables.length + 1), capacity: "4" }); setOpen(true)
  }
  const openEdit = (t: Mesa) => {
    setEditing(t); setForm({ table_number: String(t.table_number), capacity: String(t.capacity) }); setOpen(true)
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
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar esta mesa?")) return
    try { await api.deleteTable(id); setTables((prev) => prev.filter((t) => t.id !== id)) }
    catch (e: any) { toast.error(e.message || "Error") }
  }

  const statusLabel: Record<string, string> = { libre: "Libre", ocupada: "Ocupada", reservada: "Reservada", pendiente_pago: "Cobro", en_limpieza: "Limpieza", fuera_servicio: "Fuera" }
  const statusColor: Record<string, string> = { libre: "bg-green-100 text-green-700", ocupada: "bg-orange-100 text-orange-600", reservada: "bg-blue-100 text-blue-600", pendiente_pago: "bg-purple-100 text-purple-600", en_limpieza: "bg-yellow-100 text-yellow-700", fuera_servicio: "bg-gray-100 text-gray-500" }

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
                  <span className={cn("px-2 py-1 rounded text-xs font-medium", statusColor[t.status] || "bg-gray-100")}>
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
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
            <DialogHeader>
              <DialogTitle>{editing ? "Editar Mesa" : "Nueva Mesa"}</DialogTitle>
              <DialogDescription>Configura la mesa.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 mt-2">
              <Label className="space-y-1 text-sm"><span>Número *</span>
                <Input type="number" value={form.table_number} onChange={(e) => setForm((f) => ({ ...f, table_number: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm"><span>Capacidad *</span>
                <Input type="number" value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))} />
              </Label>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={saving}>
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : editing ? "Guardar cambios" : "Crear mesa"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ============================================================
// 6. GESTIÓN DE PERSONAL
// ============================================================
function PersonalPanel() {
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<AppUser | null>(null)
  const [form, setForm] = useState({ email: "", password: "", name: "", role: "cajero" })
  const [showPassword, setShowPassword] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<AppUser | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetch = () => {
    setLoading(true)
    api.getUsers().then(setUsers).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { fetch() }, [])

  const openCreate = () => {
    setEditing(null); setForm({ email: "", password: "", name: "", role: "cajero" }); setShowPassword(false); setOpen(true)
  }

  const openEdit = (u: AppUser) => {
    setEditing(u)
    setForm({ email: u.email, password: "", name: u.name, role: u.role })
    setShowPassword(false)
    setOpen(true)
  }

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("El nombre es obligatorio")
      return
    }
    if (!editing) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!form.email.trim() || !emailRegex.test(form.email.trim())) {
        toast.error("Debe ingresar un correo electrónico válido")
        return
      }
      if (!form.password || form.password.length < 6) {
        toast.error("La contraseña debe tener al menos 6 caracteres")
        return
      }
    }
    if (editing && form.password && form.password.length < 6) {
      toast.error("La nueva contraseña debe tener al menos 6 caracteres")
      return
    }
    setSaving(true)
    try {
      if (editing) {
        const payload: Record<string, any> = { name: form.name, role: form.role }
        if (form.password) payload.password = form.password
        await api.updateUser(editing.id, payload)
        setUsers((prev) => prev.map((u) => u.id === editing.id ? { ...u, name: form.name, role: form.role as any } : u))
      } else {
        const created = await api.createUser({ email: form.email, password: form.password, name: form.name, role: form.role })
        setUsers((prev) => [created, ...prev])
      }
      setOpen(false)
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSaving(false) }
  }

  const handleDelete = async () => {
    if (!deleteConfirm) return
    setDeleting(true)
    try {
      await api.deleteUser(deleteConfirm.id)
      setUsers((prev) => prev.filter((u) => u.id !== deleteConfirm.id))
      setDeleteConfirm(null)
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setDeleting(false) }
  }

  const toggleActive = async (u: AppUser) => {
    try {
      await api.updateUser(u.id, { active: !u.active })
      setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, active: !x.active } : x))
    } catch (e: any) { toast.error(e.message || "Error") }
  }

  const gerenteCount = users.filter((u) => u.role === "gerente" && u.active).length

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-muted-foreground">{users.length} usuarios registrados</span>
        <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Nuevo Usuario</Button>
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <table className="w-full">
          <thead><tr className="border-b">
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Nombre</th>
            <th className="text-left p-3 text-sm font-medium text-muted-foreground">Email</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Rol</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Estado</th>
            <th className="text-center p-3 text-sm font-medium text-muted-foreground">Acción</th>
          </tr></thead>
          <tbody>
            {users.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Sin usuarios</td></tr>
            ) : users.map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="p-3 font-medium">{u.name || "—"}</td>
                <td className="p-3 text-sm text-muted-foreground">{u.email}</td>
                <td className="p-3 text-center">
                  <Badge variant={u.role === "gerente" ? "default" : u.role === "cocinero" ? "secondary" : "outline"}>
                    {u.role === "gerente" ? "Admin" : u.role === "cocinero" ? "Cocinero" : "Cajero"}
                  </Badge>
                </td>
                <td className="p-3 text-center">
                  {u.active ? <Badge variant="default" className="bg-green-100 text-green-700 hover:bg-green-100">Activo</Badge>
                    : <Badge variant="destructive">Inactivo</Badge>}
                </td>
                <td className="p-3 text-center space-x-1">
                  <Button variant="ghost" size="icon" onClick={() => openEdit(u)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => toggleActive(u)}
                    className={u.active ? "text-destructive" : "text-green-600"}>
                    {u.active ? <Ban className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleteConfirm(u)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
            <DialogHeader>
              <DialogTitle>{editing ? "Editar Usuario" : "Nuevo Usuario"}</DialogTitle>
              <DialogDescription>{editing ? "Cambia nombre, rol o contraseña del usuario." : "Crea un nuevo empleado."}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 mt-2">
              <Label className="space-y-1 text-sm"><span>Nombre *</span>
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </Label>
              <Label className="space-y-1 text-sm">
                <span>{editing ? "Email" : "Email *"}</span>
                <Input value={form.email} disabled={!!editing} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  type="email" />
              </Label>
              <Label className="space-y-1 text-sm">
                <span>{editing ? "Nueva contraseña (dejar vacío para no cambiar, mín 6 caracteres)" : "Contraseña * (mínimo 6 caracteres)"}</span>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  />
                  {form.password && (
                    <button type="button" onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  )}
                </div>
              </Label>
              <Label className="space-y-1 text-sm"><span>Rol</span>
                <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                  className="w-full h-9 px-2 rounded-lg border border-border bg-background text-sm">
                  <option value="cajero">Cajero</option>
                  <option value="cocinero">Cocinero</option>
                  <option value="gerente">Administrador</option>
                </select>
              </Label>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={saving}>
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : editing ? "Guardar cambios" : "Crear usuario"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); handleDelete(); }}>
            <DialogHeader>
              <DialogTitle>Eliminar Usuario</DialogTitle>
              <DialogDescription>
                Esta acción es permanente. ¿Estás seguro de eliminar a{" "}
                <strong>{deleteConfirm?.name || deleteConfirm?.email}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => setDeleteConfirm(null)}>Cancelar</Button>
              <Button variant="destructive" type="submit" disabled={deleting}>
                {deleting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Eliminando...</> : "Eliminar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ============================================================
// 7. CONFIGURACIÓN
// ============================================================
function ConfigPanel() {
  const [config, setConfig] = useState<RestaurantConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<RestaurantConfig>({
    business_name: "", nit: "", address: "", phone: "", iva_percentage: 0, include_iva: false, suggested_tip: 10,
    invoice_prefix: "INV",
    kitchen_printer_ip: "",
    kitchen_printer_port: 9100,
  })
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [defaultPrinter, setDefaultPrinter] = useState<string | null>(null)
  const [printerModalOpen, setPrinterModalOpen] = useState(false)
  const [testingPrint, setTestingPrint] = useState(false)

  useEffect(() => {
    api.getConfig().then((data) => {
      if (data) setForm((f) => ({ ...f, ...data }))
      setLoading(false)
    }).catch(() => setLoading(false))
    if (isTauri()) {
      getDefaultPrinter().then(setDefaultPrinter).catch(() => {})
    }
  }, [])

  const getApiBase = () => {
    if (typeof window === "undefined") return ""
    return localStorage.getItem("restopro_local_server_url") || window.location.origin + "/api"
  }

  const getLogoUrl = (path?: string) => {
    if (!path) return null
    if (path.startsWith("http")) return path
    const base = getApiBase().replace("/api", "")
    return `${base}${path.startsWith("/") ? "" : "/"}${path}`
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingLogo(true)
    try {
      const res = await api.uploadBusinessLogo(file)
      setForm((f) => ({ ...f, logo_path: res.url }))
      toast.success("Logo subido correctamente")
    } catch (err: any) {
      toast.error(err.message || "Error al subir logo")
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      // IVA temporarily disabled until DIAN integration
      const payload = { ...form, include_iva: false, iva_percentage: 0 }
      const saved = await api.updateConfig(payload)
      setConfig(saved)
      // Sincronizar impresora de cocina de la BD al archivo local de Tauri
      if (isTauri()) {
        try {
          await syncKitchenPrinter()
        } catch (e) {
          console.error("Error sincronizando impresora de cocina:", e)
        }
      }
      toast.success("Configuración guardada")
    } catch (e: any) {
      toast.error(e.message || "Error al guardar configuración")
    }
    finally { setSaving(false) }
  }

  const handleTestPrint = async () => {
    if (!isTauri()) {
      toast.error("La impresión de prueba solo está disponible en la app de escritorio.")
      return
    }
    setTestingPrint(true)
    try {
      const result = await printTestPage()
      if (result.success) {
        toast.success(result.message || "Ticket de prueba impreso")
      } else {
        toast.warning(result.message || "No se pudo imprimir la prueba")
      }
      const current = await getDefaultPrinter()
      setDefaultPrinter(current)
    } catch (e: any) {
      toast.error(e.message || "Error al imprimir ticket de prueba")
    } finally {
      setTestingPrint(false)
    }
  }

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="w-full max-w-4xl space-y-6">
      <Card>
        <CardHeader><CardTitle>Datos del Negocio</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Label className="space-y-1 text-sm"><span>Nombre del Negocio</span>
              <Input value={form.business_name} onChange={(e) => setForm((f) => ({ ...f, business_name: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>NIT</span>
              <Input value={form.nit} onChange={(e) => setForm((f) => ({ ...f, nit: e.target.value }))} />
            </Label>
          </div>
          <Label className="space-y-1 text-sm"><span>Dirección</span>
            <Input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
          </Label>
          <div className="grid grid-cols-2 gap-4">
            <Label className="space-y-1 text-sm"><span>Teléfono</span>
              <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Propina sugerida %</span>
              <Input type="number" value={form.suggested_tip} onChange={(e) => setForm((f) => ({ ...f, suggested_tip: Number(e.target.value) }))} />
            </Label>
          </div>
          <Label className="space-y-1 text-sm"><span>Prefijo de Factura</span>
            <Input value={form.invoice_prefix} onChange={(e) => setForm((f) => ({ ...f, invoice_prefix: e.target.value }))} />
          </Label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Logo / Marca de agua</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Se mostrará centrado y con poca opacidad como fondo de las facturas.
          </p>
          {form.logo_path ? (
            <div className="relative inline-block max-w-[200px]">
              <img src={getLogoUrl(form.logo_path) || ""} alt="Logo actual" className="max-h-32 rounded border object-contain" />
              <Button variant="ghost" size="sm" className="absolute -top-2 -right-2 h-6 w-6 p-0 rounded-full" onClick={() => setForm((f) => ({ ...f, logo_path: undefined }))}>×</Button>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">Sin logo configurado. Se usa fondo.png por defecto.</div>
          )}
          <div className="flex items-center gap-2">
            <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} disabled={uploadingLogo} className="max-w-sm" />
            {uploadingLogo && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><UtensilsCrossed className="h-5 w-5" /> Opciones de Principio y Sopa</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Estas opciones aparecen como listas desplegables en la pantalla del cajero al armar un pedido. Escribilas separadas por comas.
          </p>
          <Label className="space-y-1 text-sm"><span>Opciones de Principio</span>
            <Input value={form.principio_options || ""} placeholder="Carne,Pollo,Pescado,Cerdo" onChange={(e) => setForm((f) => ({ ...f, principio_options: e.target.value }))} />
          </Label>
          <Label className="space-y-1 text-sm"><span>Opciones de Sopa</span>
            <Input value={form.sopa_options || ""} placeholder="Verduras,Sancocho,Lentejas,Sopa de pollo" onChange={(e) => setForm((f) => ({ ...f, sopa_options: e.target.value }))} />
          </Label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Printer className="h-5 w-5" /> Impresora de Cocina (Red)</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            IP y puerto de la impresora térmica de cocina conectada por cable Ethernet al router/repetidor. Esta config se comparte con todos los dispositivos.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Label className="space-y-1 text-sm"><span>Dirección IP</span>
              <Input value={form.kitchen_printer_ip || ""} placeholder="192.168.1.181" onChange={(e) => setForm((f) => ({ ...f, kitchen_printer_ip: e.target.value }))} />
            </Label>
            <Label className="space-y-1 text-sm"><span>Puerto</span>
              <Input type="number" value={form.kitchen_printer_port ?? 9100} onChange={(e) => setForm((f) => ({ ...f, kitchen_printer_port: Number(e.target.value) }))} />
            </Label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Printer className="h-5 w-5" /> Impresora de Facturas</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Impresora configurada: <span className="font-medium text-foreground">{defaultPrinter || "No configurada"}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPrinterModalOpen(true)}>
              {defaultPrinter ? "Cambiar impresora" : "Seleccionar impresora"}
            </Button>
            <Button variant="secondary" onClick={handleTestPrint} disabled={testingPrint}>
              {testingPrint ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Imprimiendo...</> : "Imprimir ticket de prueba"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Button type="submit" disabled={saving}>
        {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</> : "Guardar Configuración"}
      </Button>

      <PrinterSelectModal
        open={printerModalOpen}
        onClose={() => setPrinterModalOpen(false)}
        onSelected={async () => {
          setPrinterModalOpen(false)
          const current = await getDefaultPrinter()
          setDefaultPrinter(current)
        }}
        printerKey="default"
      />
    </form>
  )
}

function formatReportValue(v: any) {
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('es-CO') : formatCurrency(v)
  return String(v ?? '')
}

function MatrixReports() {
  const [active, setActive] = useState<'profitability' | 'hour' | 'category' | 'variance'>('profitability')
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [data, setData] = useState<any[] | null>(null)
  const [loading, setLoading] = useState(false)

  const tabs = [
    { key: 'profitability', label: 'Rentabilidad', fetch: api.getProductProfitabilityReport },
    { key: 'hour', label: 'Ventas por Hora', fetch: api.getProductHourReport },
    { key: 'category', label: 'Categoría × Pago', fetch: api.getCategoryPaymentReport },
    { key: 'variance', label: 'Recetas', fetch: api.getRecipeVarianceReport },
  ] as const

  const fetch = async () => {
    const current = tabs.find((t) => t.key === active)!
    setLoading(true)
    try {
      const fIso = from ? localDayRange(from).from : undefined
      const tIso = to ? localDayRange(to).to : undefined
      const res = await current.fetch(fIso, tIso)
      setData(res.data || [])
    } catch {
      toast.error('Error al cargar matriz')
      setData([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetch() }, [active, from, to])

  const columns = data && data.length > 0 ? Object.keys(data[0]) : []

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
        <CardTitle className="text-sm font-medium">Matrices Avanzadas</CardTitle>
        <div className="flex items-center gap-2 flex-wrap">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-32 text-xs h-8" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-32 text-xs h-8" />
          <Button variant="outline" size="sm" onClick={fetch}><RefreshCw className="h-3 w-3 mr-1" />Actualizar</Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex gap-1 mb-4 flex-wrap">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActive(t.key)}
              className={cn("px-3 py-1 text-xs rounded-full transition-colors", active === t.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80")}
            >
              {t.label}
            </button>
          ))}
        </div>
        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : !data || data.length === 0 ? (
          <p className="text-center text-muted-foreground py-6">Sin datos para el período</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b">
                  {columns.map((c) => (
                    <th key={c} className="text-left font-medium p-2 whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((row, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {columns.map((c) => (
                      <td key={c} className="p-2 whitespace-nowrap">{formatReportValue(row[c])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ============================================================
// 8. REPORTE DIARIO IMPRESO
// ============================================================
function DailyReportPrinter() {
  const [date, setDate] = useState<string>(todayLocal())
  const [config, setConfig] = useState<RestaurantConfig | null>(null)
  const isToday = date === todayLocal()
  // When viewing today, pass empty dates so backend uses cash register session start
  const { from, to } = useMemo(() => isToday ? { from: '', to: '' } : localDayRange(date), [date, isToday])
  const { sales, cashierReport, topProducts, dashboard, loading, refetch } = useReports(from, to)

  useEffect(() => {
    api.getConfig().then((c) => setConfig(c)).catch(() => {})
  }, [])

  useEffect(() => {
    refetch()
  }, [date, refetch])

  const paymentBreakdown = dashboard?.paymentBreakdown
  const totalSales = dashboard?.totalSales ?? 0
  const orderCount = dashboard?.orderCount ?? 0
  const avgTicket = orderCount > 0 ? totalSales / orderCount : 0

  const handlePrint = useCallback(async () => {
    if (!sales || !cashierReport || !dashboard) {
      toast.error("No hay datos cargados para imprimir")
      return
    }
    const safeTop = topProducts.slice(0, 5).map((p: any) => {
      const prod = Array.isArray(p) && p.length > 1 ? p[1] : p
      return {
        name: String(prod?.name || "").slice(0, 20),
        quantity: Number(prod?.quantity || 0),
      }
    })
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
    // Usar los mismos valores del dashboard para que el ticket coincida con la pantalla.
    const payload: DailyReportPayload = {
      date,
      total: Number(totalSales || 0),
      count: Number(orderCount || 0),
      avg_ticket: avgTicket,
      cashiers: (cashierReport.cashiers || []).map((c) => ({
        name: String(c.name || ""),
        total: Number(c.total || 0),
        count: Number(c.count || 0),
        opening_amount: openingMap[c.user_id] || 0,
      })),
      top_products: safeTop,
      payment_breakdown: {
        cash: Number(paymentBreakdown?.cash || 0),
        card: Number(paymentBreakdown?.card || 0),
        transfer: Number(paymentBreakdown?.transfer || 0),
        other: Number(paymentBreakdown?.other || 0),
        tiquetera: Number(paymentBreakdown?.tiquetera || 0),
      },
      business_name: config?.business_name || "RestoPro",
      nit: config?.nit || "",
      opening_amount: totalOpening,
    }
    if (payload.total === 0 && payload.count === 0) {
      toast.warning("No hay ventas para imprimir en la fecha seleccionada")
      return
    }
    if (!isTauri()) {
      toast.error("La impresión de tickets solo funciona en la app de escritorio")
      return
    }
    try {
      const result = await printDailyReportNative(payload)
      if (result.success) {
        toast.success("Ticket de reporte diario impreso")
      } else {
        toast.warning(result.message || "No se pudo imprimir el reporte")
      }
    } catch (e: any) {
      toast.error(e.message || "Error al imprimir reporte")
    }
  }, [sales, cashierReport, dashboard, topProducts, date, avgTicket, paymentBreakdown, config, from, to, isToday])

  const handlePrintTest = useCallback(async () => {
    if (!isTauri()) {
      toast.error("La impresión de tickets solo funciona en la app de escritorio")
      return
    }
    try {
      const result = await printDailyReportTest()
      if (result.success) {
        toast.success("Ticket de prueba impreso. Si no ves montos, el problema es formato de impresora.")
      } else {
        toast.warning(result.message || "No se pudo imprimir el ticket de prueba")
      }
    } catch (e: any) {
      toast.error(e.message || "Error al imprimir ticket de prueba")
    }
  }, [])

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Printer className="h-5 w-5" /> Reporte Diario de Ventas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
          </div>
          <Button onClick={handlePrint} disabled={loading || !sales || !cashierReport || !dashboard}>
            {loading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Cargando...</> : "Imprimir Ticket"}
          </Button>
          <Button variant="outline" onClick={handlePrintTest}>
            Imprimir prueba
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando datos del día...
          </div>
        ) : !dashboard || !sales ? (
          <p className="text-sm text-muted-foreground">No se pudieron cargar los datos del día.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Total ventas</p>
              <p className="text-lg font-bold text-green-600">{formatCurrency(totalSales)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Órdenes</p>
              <p className="text-lg font-bold">{orderCount}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Ticket promedio</p>
              <p className="text-lg font-bold">{formatCurrency(avgTicket)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Tiquetera</p>
              <p className="text-lg font-bold text-amber-600">{formatCurrency(dashboard.tiqueteraTotal || 0)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Efectivo</p>
              <p className="text-lg font-bold">{formatCurrency(paymentBreakdown?.cash || 0)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Transferencia</p>
              <p className="text-lg font-bold text-blue-600">{formatCurrency(paymentBreakdown?.transfer || 0)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Tarjeta</p>
              <p className="text-lg font-bold">{formatCurrency(paymentBreakdown?.card || 0)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Otros</p>
              <p className="text-lg font-bold">{formatCurrency(paymentBreakdown?.other || 0)}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ============================================================
// 9. REPORTES FINANCIEROS
// ============================================================
function ReportesPanel() {
  return (
    <div className="space-y-6">
      <DailyReportPrinter />
      <MatrixReports />
      <CreditNotesViewer />
      <CajaHistorico />
      <AuditLogViewer />
    </div>
  )
}

function CajaHistorico() {
  const [records, setRecords] = useState<CashRegisterRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [cashiers, setCashiers] = useState<AppUser[]>([])
  const [selectedCashier, setSelectedCashier] = useState("")
  const [detailCache, setDetailCache] = useState<Record<string, any>>({})
  const [loadingDetail, setLoadingDetail] = useState(false)

  useEffect(() => {
    api.getUsers().then((users) => {
      setCashiers(users.filter((u) => u.role === "cajero" || u.role === "gerente"))
    }).catch(() => {})
  }, [])

  const fetch = () => {
    setLoading(true)
    const fromIso = dateFrom ? localDayRange(dateFrom).from : undefined
    const toIso = dateTo ? localDayRange(dateTo).to : undefined
    api.getRegisterHistoryFiltered({
      from: fromIso,
      to: toIso,
      user_id: selectedCashier || undefined,
    }).then(setRecords).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { fetch() }, [])

  const toggleExpand = async (id: string) => {
    if (expanded === id) {
      setExpanded(null)
      return
    }
    setExpanded(id)
    if (!detailCache[id]) {
      setLoadingDetail(true)
      try {
        const detail = await api.getRegisterHistoryDetail(id)
        if (detail) {
          setDetailCache((prev) => ({ ...prev, [id]: detail }))
        }
      } catch {}
      setLoadingDetail(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
        <CardTitle>Historial de Arqueos de Caja</CardTitle>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedCashier}
            onChange={(e) => setSelectedCashier(e.target.value)}
            className="h-8 text-xs px-2 rounded border border-border bg-background max-w-[120px]"
          >
            <option value="">Todos los cajeros</option>
            {cashiers.map((c) => (
              <option key={c.id} value={c.id}>{c.name || c.email}</option>
            ))}
          </select>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-32 text-xs h-8" />
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-32 text-xs h-8" />
          <Button variant="outline" size="sm" onClick={fetch}><Search className="h-3 w-3 mr-1" />Filtrar</Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : records.length === 0 ? (
          <p className="text-center text-muted-foreground py-6">Sin registros de caja</p>
        ) : (
          <div className="space-y-2">
            {records.map((r) => {
              const isOpen = r.status === "abierta"
              const initial = Number(r.initial_amount)
              const sales = Number(r.total_sales)
              const income = Number(r.total_manual_income)
              const expenses = Number(r.total_manual_expenses)
              const expected = Number(r.expected_cash)
              const counted = r.counted_cash != null ? Number(r.counted_cash) : null
              const diff = r.difference != null ? Number(r.difference) : null
              const movimiento = sales + income - expenses
              const detail = detailCache[r.id]
              const orders = detail?.orders || []
              const movements = detail?.movements || []

              return (
                <div key={r.id} className="border rounded-lg">
                  <button onClick={() => toggleExpand(r.id)}
                    className="w-full flex items-center justify-between p-3 text-sm hover:bg-accent/50 transition-colors">
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge variant={isOpen ? "default" : "secondary"} className="text-xs shrink-0">
                        {isOpen ? "Abierta" : "Cerrada"}
                      </Badge>
                      <span className="font-medium truncate">{new Date(r.opened_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}</span>
                      <span className="text-muted-foreground shrink-0 hidden sm:inline">{new Date(r.opened_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {isOpen ? (
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-muted-foreground">Inicial:</span>
                          <span className="font-medium">{formatCurrency(initial)}</span>
                          {movimiento !== 0 && (
                            <span className={cn("ml-1 text-xs font-medium px-1.5 py-0.5 rounded", movimiento > 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                              {movimiento > 0 ? `+${formatCurrency(movimiento)}` : formatCurrency(movimiento)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className={cn(
                          "text-xs font-medium px-2 py-0.5 rounded whitespace-nowrap",
                          diff === 0 ? "bg-blue-100 text-blue-700" :
                          diff != null && diff > 0 ? "bg-green-100 text-green-700" :
                          diff != null && diff < 0 ? "bg-red-100 text-red-700" :
                          "bg-gray-100 text-gray-600"
                        )}>
                          {diff === 0 ? "Cuadrado" :
                           diff != null && diff > 0 ? `Sobra ${formatCurrency(diff)}` :
                           diff != null && diff < 0 ? `Falta ${formatCurrency(Math.abs(diff))}` :
                           "Sin cerrar"}
                        </span>
                      )}
                      {expanded === r.id ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                    </div>
                  </button>
                  {expanded === r.id && (
                    <div className="px-3 pb-3 border-t pt-3">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div className="space-y-2">
                          <div>
                            <span className="text-muted-foreground text-xs">Apertura (monto inicial)</span>
                            <p className="font-medium">{formatCurrency(initial)}</p>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-xs">Ingresos manuales</span>
                            <p className="font-medium text-green-600">+{formatCurrency(income)}</p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <span className="text-muted-foreground text-xs">Ventas del turno</span>
                            <p className="font-medium">+{formatCurrency(sales)}</p>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-xs">Egresos</span>
                            <p className="font-medium text-red-600">−{formatCurrency(expenses)}</p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <span className="text-muted-foreground text-xs">Monto esperado</span>
                            <p className="font-bold text-base">
                              {isOpen ? "—" : formatCurrency(expected)}
                            </p>
                            <span className="text-[10px] text-muted-foreground">
                              apertura + ventas + ingresos − egresos
                            </span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <span className="text-muted-foreground text-xs">Monto contado</span>
                            <p className="font-bold text-base">{counted !== null ? formatCurrency(counted) : "—"}</p>
                          </div>
                          <div className={cn("rounded-lg p-2 flex flex-col justify-center items-center",
                            diff === 0 ? "bg-blue-50" :
                            diff != null && diff > 0 ? "bg-green-50" :
                            diff != null && diff < 0 ? "bg-red-50" :
                            "bg-gray-50")}>
                            <span className="text-[10px] text-muted-foreground">
                              {diff === 0 ? "Cuadrado" :
                               diff != null && diff > 0 ? "Sobrante" :
                               diff != null && diff < 0 ? "Faltante" :
                               "Diferencia"}
                            </span>
                            <p className={cn("text-base font-bold",
                              diff === 0 ? "text-blue-700" :
                              diff != null && diff > 0 ? "text-green-700" :
                              diff != null && diff < 0 ? "text-red-700" :
                              "text-gray-400")}>
                              {diff === 0 ? "$0" :
                               diff != null && diff > 0 ? `+${formatCurrency(diff)}` :
                               diff != null && diff < 0 ? formatCurrency(diff) :
                               "—"}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Desglose detallado */}
                      <div className="mt-3 pt-3 border-t space-y-3">
                        {loadingDetail && !detail ? (
                          <div className="flex justify-center py-3"><Loader2 className="h-4 w-4 animate-spin" /></div>
                        ) : (
                          <>
                            {/* Lista de Órdenes */}
                            <div>
                              <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
                                <Receipt className="h-3.5 w-3.5" />
                                Ventas del turno ({orders.length} órdenes)
                              </p>
                              {orders.length === 0 ? (
                                <p className="text-xs text-muted-foreground pl-5">Sin ventas</p>
                              ) : (
                                <div className="max-h-40 overflow-y-auto space-y-1">
                                  {orders.map((o: any) => (
                                    <div key={o.id} className="flex items-center justify-between text-xs pl-5 py-1">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-muted-foreground font-mono">#{o.id.slice(0, 8)}</span>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0">
                                        <span className="text-muted-foreground text-[10px]">{new Date(o.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
                                        <span className="font-medium">{formatCurrency(Number(o.total))}</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Lista de Movimientos */}
                            <div>
                              <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
                                <ArrowDownToLine className="h-3.5 w-3.5" />
                                Movimientos manuales ({movements.length})
                              </p>
                              {movements.length === 0 ? (
                                <p className="text-xs text-muted-foreground pl-5">Sin movimientos</p>
                              ) : (
                                <div className="max-h-40 overflow-y-auto space-y-1">
                                  {movements.map((m: any) => (
                                    <div key={m.id} className="flex items-center justify-between text-xs pl-5 py-1">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        {m.type === "ingreso_manual" ? (
                                          <ArrowDownToLine className="h-3 w-3 text-green-600 shrink-0" />
                                        ) : (
                                          <ArrowUpFromLine className="h-3 w-3 text-red-500 shrink-0" />
                                        )}
                                        <span className="text-muted-foreground truncate max-w-[140px]">{m.description || "—"}</span>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0">
                                        <span className="text-muted-foreground text-[10px]">{new Date(m.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>
                                        <span className={cn("font-medium", m.type === "ingreso_manual" ? "text-green-600" : "text-red-600")}>
                                          {m.type === "ingreso_manual" ? "+" : "−"}{formatCurrency(Number(m.amount))}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {(r.closed_at || r.observations) && (
                        <div className="grid grid-cols-2 gap-3 text-xs mt-3 pt-3 border-t">
                          {r.closed_at && (
                            <div><span className="text-muted-foreground">Cierre:</span> <span className="font-medium">{new Date(r.closed_at).toLocaleString("es-CO")}</span></div>
                          )}
                          {r.observations && (
                            <div className={r.closed_at ? "" : "col-span-2"}><span className="text-muted-foreground">Observaciones:</span> <span>{r.observations}</span></div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
)
}

function CreditNotesViewer() {
  const [notes, setNotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [usersMap, setUsersMap] = useState<Record<string, string>>({})
  const [date, setDate] = useState<string>(todayLocal())

  const isToday = date === todayLocal()
  // When viewing today, pass empty dates so backend uses cash register session start
  const fetch = useCallback(() => {
    setLoading(true)
    const from = isToday ? '' : new Date(`${date}T00:00:00`).toISOString()
    const to = isToday ? '' : new Date(`${date}T23:59:59.999`).toISOString()
    api.getCreditNotes(from, to)
      .then((res) => setNotes(res.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [date, isToday])

  useEffect(() => {
    fetch()
    api.getUsers().then((users) => {
      const map: Record<string, string> = {}
      for (const u of users) map[u.id] = u.name
      setUsersMap(map)
    }).catch(() => {})
  }, [fetch])

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
        <CardTitle className="flex items-center gap-2">
          <Receipt className="h-5 w-5" />
          Notas de Crédito / Recibos Anulados
        </CardTitle>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 px-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
          </div>
          <Button variant="outline" size="sm" onClick={fetch}><Search className="h-3 w-3 mr-1" />Actualizar</Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : notes.length === 0 ? (
          <p className="text-center text-muted-foreground py-6">Sin notas de crédito registradas</p>
        ) : (
          <div className="bg-card rounded-lg border overflow-hidden">
            <table className="w-full">
              <thead><tr className="border-b">
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Fecha/Hora</th>
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Nota de Crédito</th>
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Factura Anulada</th>
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Motivo</th>
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Monto</th>
                <th className="text-left p-2 text-xs font-medium text-muted-foreground">Usuario</th>
              </tr></thead>
              <tbody>
                {notes.map((note) => (
                  <tr key={note.id} className="border-b last:border-0 text-xs align-top">
                    <td className="p-2 text-muted-foreground whitespace-nowrap">{new Date(note.created_at).toLocaleString("es-CO")}</td>
                    <td className="p-2 font-medium">{note.credit_note_number}</td>
                    <td className="p-2">{note.invoice_number || note.invoice_id.slice(0, 8)}</td>
                    <td className="p-2">{note.reason || "—"}</td>
                    <td className="p-2 text-red-600 font-medium">{formatCurrency(Number(note.total))}</td>
                    <td className="p-2">{note.user_id ? (usersMap[note.user_id] || note.user_id.slice(0, 8)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const ENTITY_LABELS: Record<string, string> = {
  producto: "Producto",
  categoria: "Categoría",
  usuario: "Usuario",
  configuracion: "Configuración",
  inventario: "Inventario",
  orden: "Pedido",
  caja: "Caja",
  pago: "Pago",
}

const ACTION_LABELS: Record<string, string> = {
  crear: "Crear",
  editar: "Editar",
  eliminar: "Eliminar",
  abrir: "Abrir caja",
  cerrar: "Cerrar caja",
  movimiento: "Movimiento",
  pago: "Registrar pago",
  cambiar_estado: "Cambiar estado",
  anular: "Anular recibo",
}

function formatAuditKey(key: string): string {
  const labels: Record<string, string> = {
    amount: "Monto",
    reference: "Referencia",
    change: "Cambio",
    order_id: "Pedido",
    splits: "Pagos",
    type: "Tipo",
    status: "Estado",
    notes: "Notas",
    initial_amount: "Monto inicial",
    counted_cash: "Efectivo contado",
    difference: "Diferencia",
    observations: "Observaciones",
    stock_before: "Stock anterior",
    stock_after: "Stock nuevo",
    quantity: "Cantidad",
    product_id: "Producto",
    name: "Nombre",
    email: "Correo",
    role: "Rol",
    price: "Precio",
    description: "Descripción",
    category_id: "Categoría",
    active: "Activo",
    business_name: "Negocio",
    nit: "NIT",
    address: "Dirección",
    phone: "Teléfono",
  }
  return labels[key] || key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
}

function isMoneyKey(key: string): boolean {
  return /amount|change|price|total|subtotal|difference|counted_cash|initial_amount|cost/i.test(key)
}

function formatAuditValue(value: any): React.ReactNode {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value)
      return formatAuditValue(parsed)
    } catch {
      // Not a JSON string, fall through to plain string rendering.
    }
  }
  if (typeof value === "boolean") return value ? "Sí" : "No"
  if (typeof value === "number") return value.toLocaleString("es-CO")
  if (typeof value !== "object") return String(value)

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">—</span>
    return (
      <ul className="space-y-1">
        {value.map((item, idx) => (
          <li key={idx} className="bg-muted/40 rounded p-1.5">{formatAuditValue(item)}</li>
        ))}
      </ul>
    )
  }

  const entries = Object.entries(value).filter(([_, v]) => v !== null && v !== undefined && v !== "")
  if (entries.length === 0) return <span className="text-muted-foreground">—</span>

  return (
    <div className="space-y-1">
      {entries.map(([k, v]) => {
        const val = isMoneyKey(k) && typeof v === "number"
          ? formatCurrency(v)
          : typeof v === "object"
            ? formatAuditValue(v)
            : String(v)
        return (
          <div key={k} className="flex flex-wrap gap-1 text-xs">
            <span className="font-medium text-muted-foreground min-w-[90px]">{formatAuditKey(k)}:</span>
            <span className="text-foreground break-all">{val}</span>
          </div>
        )
      })}
    </div>
  )
}

function AuditLogViewer() {
  const [logs, setLogs] = useState<any[]>([])
  const [usersMap, setUsersMap] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [entityFilter, setEntityFilter] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")

  const pageSize = 20

  const fetch = (p = page) => {
    setLoading(true)
    api.getAuditLogs(p, pageSize, {
      entity: entityFilter || undefined,
      from: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      to: dateTo ? new Date(dateTo + "T23:59:59").toISOString() : undefined,
    }).then((res) => { setLogs(res.data); setTotal(res.count); setPage(res.page || p) })
      .catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => {
    fetch()
    api.getUsers().then((users) => {
      const map: Record<string, string> = {}
      for (const u of users) map[u.id] = u.name
      setUsersMap(map)
    }).catch(() => {})
  }, [])

  const allEntities = Array.from(new Set(logs.map((l) => l.entity))).sort()

  const actionVariant = (action: string) => {
    if (action === "crear" || action === "abrir") return "default"
    if (action === "editar" || action === "movimiento" || action === "cambiar_estado") return "secondary"
    if (action === "pago") return "outline"
    if (action === "anular") return "destructive"
    return "destructive"
  }

  const totalPages = Math.ceil(total / pageSize) || 1

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4">
        <div className="flex flex-row items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            Log de Auditoría
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)}
              className="h-9 text-sm px-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50">
              <option value="">Todas las entidades</option>
              {allEntities.map((e) => <option key={e} value={e}>{ENTITY_LABELS[e] || e}</option>)}
            </select>
            <div className="flex items-center gap-1">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-36 text-sm h-9" />
              <span className="text-muted-foreground text-sm">-</span>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-36 text-sm h-9" />
            </div>
            <Button variant="outline" size="sm" onClick={() => fetch(1)} className="h-9"><Search className="h-4 w-4 mr-1" />Buscar</Button>
            <Button variant="ghost" size="sm" onClick={() => { setEntityFilter(""); setDateFrom(""); setDateTo(""); setTimeout(() => fetch(1), 0) }} className="h-9">Limpiar</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : logs.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <Activity className="h-10 w-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Sin registros de auditoría</p>
          </div>
        ) : (
          <>
            <div className="rounded-xl border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/60">
                  <tr>
                    <th className="text-left p-3 font-semibold text-muted-foreground w-44">Fecha/Hora</th>
                    <th className="text-left p-3 font-semibold text-muted-foreground w-40">Usuario</th>
                    <th className="text-left p-3 font-semibold text-muted-foreground w-36">Entidad</th>
                    <th className="text-center p-3 font-semibold text-muted-foreground w-32">Acción</th>
                    <th className="text-left p-3 font-semibold text-muted-foreground">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log, idx) => (
                    <tr key={log.id} className={cn("border-b last:border-0 align-top hover:bg-muted/30 transition-colors", idx % 2 === 1 ? "bg-muted/20" : "bg-card")}>
                      <td className="p-3 text-muted-foreground whitespace-nowrap text-xs">
                        {new Date(log.created_at).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="p-3 font-medium">
                        {log.user_id ? (usersMap[log.user_id] || "Usuario desconocido") : "—"}
                        {log.user_id && <span className="block text-[10px] text-muted-foreground font-normal">{log.user_id.slice(0, 8)}</span>}
                      </td>
                      <td className="p-3">
                        <span className="font-medium">{ENTITY_LABELS[log.entity] || log.entity}</span>
                        {log.entity_id && <span className="block text-[10px] text-muted-foreground">ID: {String(log.entity_id).slice(0, 8)}</span>}
                      </td>
                      <td className="p-3 text-center">
                        <Badge variant={actionVariant(log.action)} className="text-xs whitespace-nowrap">
                          {ACTION_LABELS[log.action] || log.action}
                        </Badge>
                      </td>
                      <td className="p-3 min-w-[260px]">
                        {formatAuditValue(log.new_values)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-4">
              <span className="text-sm text-muted-foreground">{total} registro{total !== 1 ? "s" : ""} · Página {page} de {totalPages}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => fetch(page - 1)}>Anterior</Button>
                <span className="text-sm font-medium px-2 min-w-[3rem] text-center">{page}</span>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => fetch(page + 1)}>Siguiente</Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}



export {
  DashboardPanel,
  ProductosPanel,
  InventarioPanel,
  RecetasPanel,
  MesasPanel,
  PersonalPanel,
  ConfigPanel,
  ReportesPanel,
}
