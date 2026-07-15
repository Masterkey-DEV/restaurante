"use client"

import { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Search, FileText, ChevronLeft, ChevronRight, Loader2, Eye, XCircle, Calendar } from "lucide-react"
import { toast } from "sonner"
import { apiOffline as api } from "@/lib/api-offline"
import type { Invoice, ApiListResponse } from "@/lib/types"
import { formatCOP } from "@/lib/format"
import { cn, todayLocal, localDayRange } from "@/lib/utils"

const STATUS_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  emitida: "Emitida",
  rechazada: "Rechazada",
  anulada: "Anulada",
}

const STATUS_COLORS: Record<string, string> = {
  pendiente: "bg-yellow-100 text-yellow-800 border-yellow-200",
  emitida: "bg-green-100 text-green-800 border-green-200",
  rechazada: "bg-red-100 text-red-800 border-red-200",
  anulada: "bg-gray-100 text-gray-500 border-gray-200",
}

interface InvoiceRow extends Invoice {
  table_number?: number
}

const PAGE_SIZE = 10

export default function InvoiceHistoryPage() {
  const router = useRouter()
  const [invoices, setInvoices] = useState<InvoiceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("todas")
  const [sortBy, setSortBy] = useState("created_at")
  const [sortOrder, setSortOrder] = useState("desc")
  const [{ from, to }, setRange] = useState(() => {
    const { from, to } = localDayRange(todayLocal())
    return { from, to }
  })

  const fetchInvoices = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const res = await api.getInvoices({
        page: p,
        pageSize: PAGE_SIZE,
        sort_by: sortBy,
        sort_order: sortOrder,
        status: statusFilter !== "todas" ? statusFilter : undefined,
        search: search || undefined,
        from: from || undefined,
        to: to || undefined,
      })
      if (!res) { setInvoices([]); setTotalCount(0); return }
      setInvoices((res as ApiListResponse<InvoiceRow>).data ?? [])
      setTotalCount((res as ApiListResponse<InvoiceRow>).count ?? 0)
    } catch (e: any) {
      toast.error(e.message || "Error al cargar facturas")
    } finally {
      setLoading(false)
    }
  }, [sortBy, sortOrder, statusFilter, search, from, to])

  useEffect(() => { fetchInvoices(page) }, [page, fetchInvoices])

  const handleCancelInvoice = useCallback(async (inv: InvoiceRow) => {
    const reason = prompt(`Motivo para anular la factura ${inv.invoice_number}:`)
    if (!reason || !reason.trim()) return
    try {
      await api.createCreditNote({ invoice_id: inv.id, reason: reason.trim(), total: inv.total })
      toast.success(`Factura ${inv.invoice_number} anulada exitosamente`)
      fetchInvoices(page)
    } catch (e: any) {
      toast.error(e.message || "Error al anular factura")
    }
  }, [page, fetchInvoices])

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const isToday = from === localDayRange(todayLocal()).from && to === localDayRange(todayLocal()).to

  const clearFilters = () => {
    setSearch(""); setStatusFilter("todas"); setSortBy("created_at"); setSortOrder("desc"); setPage(1)
    const { from, to } = localDayRange(todayLocal())
    setRange({ from, to })
  }
  const hasFilters = search || statusFilter !== "todas" || sortBy !== "created_at" || !isToday

  return (
    <div className="h-full w-full overflow-auto bg-background">
      <div className="max-w-7xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">Historial de Facturas</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder="Buscar por número, cliente o NIT..."
              className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50" />
          </div>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}
            className="h-9 px-2.5 text-sm rounded-lg border border-border bg-background">
            <option value="todas">Todos los estados</option>
            <option value="emitida">Emitida</option>
            <option value="pendiente">Pendiente</option>
            <option value="rechazada">Rechazada</option>
            <option value="anulada">Anulada</option>
          </select>
          <select value={`${sortBy}-${sortOrder}`} onChange={(e) => { const [f, o] = e.target.value.split("-"); setSortBy(f); setSortOrder(o as any); setPage(1) }}
            className="h-9 px-2.5 text-sm rounded-lg border border-border bg-background">
            <option value="created_at-desc">Más recientes</option>
            <option value="created_at-asc">Más antiguos</option>
            <option value="total-desc">Mayor total</option>
            <option value="total-asc">Menor total</option>
            <option value="customer_name-asc">Cliente A-Z</option>
            <option value="customer_name-desc">Cliente Z-A</option>
            <option value="invoice_number-asc"># Factura A-Z</option>
            <option value="invoice_number-desc"># Factura Z-A</option>
          </select>
          <div className="flex items-center gap-2 border border-border rounded-lg px-2 py-1 bg-background">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <input type="date" value={from.slice(0, 10)} max={to.slice(0, 10)}
              onChange={(e) => { setRange({ from: e.target.value + "T00:00:00Z", to }); setPage(1) }}
              className="h-7 px-1 text-sm bg-transparent focus:outline-none" />
            <span className="text-muted-foreground text-xs">-</span>
            <input type="date" value={to.slice(0, 10)} min={from.slice(0, 10)}
              onChange={(e) => { setRange({ from, to: e.target.value + "T23:59:59Z" }); setPage(1) }}
              className="h-7 px-1 text-sm bg-transparent focus:outline-none" />
          </div>
          <button
            onClick={() => { const { from, to } = localDayRange(todayLocal()); setRange({ from, to }); setPage(1) }}
            className={cn("text-xs px-2.5 py-2 rounded-lg border transition-colors", isToday ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted")}>
            Hoy
          </button>
          <button
            onClick={() => { const d = new Date(Date.now() - 86400000).toLocaleDateString('en-CA'); const { from, to } = localDayRange(d); setRange({ from, to }); setPage(1) }}
            className="text-xs px-2.5 py-2 rounded-lg border border-border hover:bg-muted transition-colors">
            Ayer
          </button>
          <button
            onClick={() => { setRange({ from: "", to: "" }); setPage(1) }}
            className={cn("text-xs px-2.5 py-2 rounded-lg border transition-colors", from === "" && to === "" ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted")}>
            Todos
          </button>
          {hasFilters && (
            <button onClick={clearFilters} className="text-xs text-primary underline hover:no-underline">Limpiar filtros</button>
          )}
        </div>

        <div className="border border-border rounded-xl overflow-hidden bg-card">
          {loading ? (
            <div className="flex items-center justify-center h-48 text-muted-foreground text-sm gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando facturas...
            </div>
          ) : invoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
              <FileText className="h-8 w-8 opacity-30" />
              <p className="text-sm">No se encontraron facturas</p>
              {hasFilters && (
                <button onClick={clearFilters} className="text-xs text-primary underline">Limpiar filtros</button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="text-left px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground"># Factura</th>
                    <th className="text-left px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Cliente</th>
                    <th className="text-center px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Mesa</th>
                    <th className="text-right px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Total</th>
                    <th className="text-center px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Estado</th>
                    <th className="text-center px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Fecha</th>
                    <th className="text-center px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs font-medium">{inv.invoice_number}</td>
                      <td className="px-4 py-3 max-w-[200px] truncate">
                        {inv.customer_name || <span className="text-muted-foreground italic">Consumidor final</span>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {inv.table_number ? (
                          <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-muted text-xs font-bold">
                            {inv.table_number}
                          </span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatCOP(Number(inv.total))}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-full border ${STATUS_COLORS[inv.status] || ""}`}>
                          {STATUS_LABELS[inv.status] || inv.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-muted-foreground text-xs tabular-nums">
                        {new Date(inv.created_at).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => router.push(`/recibo?id=${inv.id}`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-primary/10 text-primary hover:bg-primary/20">
                            <Eye className="h-3 w-3" /> Ver
                          </button>
                          {inv.status !== "anulada" && (
                            <button onClick={() => handleCancelInvoice(inv)} title="Anular factura"
                              className="inline-flex items-center justify-center h-7 w-7 rounded-md bg-red-100 text-red-700 hover:bg-red-200">
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4">
            <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-border hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed">
              <ChevronLeft className="h-4 w-4" /> Anterior
            </button>
            <span className="text-sm text-muted-foreground tabular-nums">
              Pág. {page} de {totalPages} ({totalCount} facturas)
            </span>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-border hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed">
              Siguiente <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
