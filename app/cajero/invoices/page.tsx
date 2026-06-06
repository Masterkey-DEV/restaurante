"use client"

import { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Search, FileText, ChevronLeft, ChevronRight, Loader2, Eye } from "lucide-react"
import { api, type Invoice, type ApiListResponse } from "@/lib/api"
import { formatCOP } from "@/lib/format"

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
  orders?: {
    table_id?: string
    tables?: {
      table_number?: number
    }
  }
}

export default function InvoiceHistoryPage() {
  const router = useRouter()
  const [invoices, setInvoices] = useState<InvoiceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [search, setSearch] = useState("")
  const pageSize = 10

  const fetchInvoices = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const res = await api.getInvoices(p) as ApiListResponse<InvoiceRow>
      setInvoices(res.data)
      setTotalCount(res.count)
    } catch (e: any) {
      console.error("Error al cargar facturas", e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchInvoices(page)
  }, [page, fetchInvoices])

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

  const filtered = search
    ? invoices.filter((inv) => {
        const q = search.toLowerCase()
        return (
          inv.invoice_number?.toLowerCase().includes(q) ||
          inv.customer_name?.toLowerCase().includes(q) ||
          inv.customer_document_number?.toLowerCase().includes(q)
        )
      })
    : invoices

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background">
      <div className="max-w-6xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Historial de Facturas</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Total: {totalCount} factura{totalCount !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por número, cliente o documento..."
            className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-background transition-all"
          />
        </div>

        <div className="border border-border rounded-xl overflow-hidden bg-card">
          {loading ? (
            <div className="flex items-center justify-center h-48 text-muted-foreground text-sm gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Cargando facturas...
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
              <FileText className="h-8 w-8 opacity-30" />
              <p className="text-sm">No se encontraron facturas</p>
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
                  {filtered.map((inv) => (
                    <tr key={inv.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs font-medium">{inv.invoice_number}</td>
                      <td className="px-4 py-3 max-w-[200px] truncate">
                        {inv.customer_name || <span className="text-muted-foreground italic">Consumidor final</span>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {inv.orders?.tables?.table_number ? (
                          <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-muted text-xs font-bold">
                            {inv.orders.tables.table_number}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatCOP(Number(inv.total))}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-full border ${STATUS_COLORS[inv.status] || "bg-gray-100 text-gray-600 border-gray-200"}`}>
                          {STATUS_LABELS[inv.status] || inv.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-muted-foreground text-xs tabular-nums">
                        {new Date(inv.created_at).toLocaleDateString("es-CO", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => router.push(`/recibo/${inv.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                        >
                          <Eye className="h-3 w-3" />
                          Ver
                        </button>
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
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-border hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
              Anterior
            </button>
            <span className="text-sm text-muted-foreground tabular-nums">
              Pág. {page} de {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-border hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Siguiente
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
