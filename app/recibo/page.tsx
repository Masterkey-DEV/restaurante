"use client"

import { useEffect, useState, useRef, useCallback, useMemo, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Loader2, Printer, ArrowLeft, XCircle } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { apiOffline as api } from "@/lib/api-offline"
import type { Invoice } from "@/lib/types"
import Receipt from "@/components/receipt"
import type { ReceiptHandle } from "@/components/receipt"
import { useThermalPrint } from "@/hooks/use-thermal-print"
import PrinterSelectModal from "@/components/printer-select-modal"
import {
  isTauri,
  getDefaultPrinter,
  printInvoiceNative,
  buildPrintPayload,
  buildTicketData,
  fallbackBrowserPrint,
} from "@/lib/tauri-print"
import type { Order } from "@/lib/types"

interface InvoiceItem {
  id?: string
  product_id?: string
  description?: string
  quantity: number
  unit_price: number
  subtotal: number
  iva_percentage?: number
  iva_amount?: number
}

interface FullInvoice extends Invoice {
  invoice_items?: InvoiceItem[]
}

interface Payment {
  type: string
  amount: number
}

function ReciboContent() {
  const searchParams = useSearchParams()
  const id = searchParams.get("id") || ""
  const change = Number(searchParams.get("change") || 0)
  const autoPrint = searchParams.get("autoPrint") === "true"
  const [invoice, setInvoice] = useState<FullInvoice | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [order, setOrder] = useState<{ table_number?: number | null } | null>(null)
  const [config, setConfig] = useState<{ business_name: string; nit: string; address: string; phone: string; invoice_prefix: string; logo_path?: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [printed, setPrinted] = useState(false)
  const [printerModalOpen, setPrinterModalOpen] = useState(false)
  const receiptRef = useRef<ReceiptHandle>(null)
  const { printInvoice } = useThermalPrint()
  const router = useRouter()

  useEffect(() => {
    if (!id) return
    ;(api.getInvoice(id) as Promise<FullInvoice>)
      .then(async (inv) => {
        try {
          const [pays, cfg, ord] = await Promise.all([
            api.getOrderPayments(inv.order_id),
            api.getConfig().catch(() => null),
            api.getOrder(inv.order_id).catch(() => null) as Promise<Order | null>,
          ])
          setPayments(pays || [])
          if (ord) {
            setOrder({ table_number: ord.tables?.table_number })
            if (ord.order_items && inv.invoice_items) {
              for (const item of inv.invoice_items) {
                if (!item.description) {
                  const match = ord.order_items.find(
                    (oi) => oi.unit_price === item.unit_price && oi.quantity === item.quantity
                  )
                  if (match) item.description = match.products?.name
                }
              }
            }
          }
          if (cfg) setConfig({
            business_name: cfg.business_name || "Restaurante",
            nit: cfg.nit || "",
            address: cfg.address || "",
            phone: cfg.phone || "",
            invoice_prefix: cfg.invoice_prefix || "",
            logo_path: cfg.logo_path,
          })
        } catch { /* no payments */ }
        setInvoice(inv)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (autoPrint && !loading && invoice && !printed) {
      setPrinted(true)
      const timer = setTimeout(() => {
        handlePrint()
      }, 600)
      return () => clearTimeout(timer)
    }
  }, [autoPrint, loading, invoice, printed])

  const handleCancelInvoice = useCallback(async () => {
    if (!invoice) return
    const reason = prompt(`Motivo para anular la factura ${invoice.invoice_number}:`)
    if (!reason || !reason.trim()) return
    try {
      await api.createCreditNote({ invoice_id: invoice.id, reason: reason.trim(), total: invoice.total })
      toast.success(`Factura ${invoice.invoice_number} anulada`)
      router.refresh()
    } catch (e: any) {
      toast.error(e.message || "Error al anular factura")
    }
  }, [invoice, router])

  const ticketData = useMemo(() => {
    if (!invoice) return null
    return buildTicketData({
      invoice,
      order: order || undefined,
      payments,
      change,
      config: config || undefined,
    })
  }, [invoice, order, payments, change, config])

  const doPrint = useCallback(async () => {
    if (!invoice || !ticketData) return

    if (isTauri()) {
      const defaultPrinter = await getDefaultPrinter()
      if (!defaultPrinter) {
        setPrinterModalOpen(true)
        return
      }
      const payload = buildPrintPayload({
        invoice,
        order: order || undefined,
        payments,
        change,
        config: config || undefined,
      })
      let printingToast: string | number | undefined
      try {
        printingToast = toast.loading("Imprimiendo ticket...")
        const result = await printInvoiceNative(payload)
        if (result.success) {
          toast.success(result.message || "Ticket impreso correctamente", { id: printingToast })
        } else {
          toast.warning(result.message || "La impresión no se completó", { id: printingToast })
          fallbackBrowserPrint(ticketData)
        }
      } catch (e: any) {
        const msg = e.message || "Error al imprimir"
        if (printingToast !== undefined) toast.dismiss(printingToast)
        toast.error(msg)
        // Fallback: abrir el ticket en una ventana del navegador para imprimir con cualquier impresora.
        fallbackBrowserPrint(ticketData)
      }
      return
    }

    if (receiptRef.current) {
      receiptRef.current.print()
    } else {
      await printInvoice(id, change)
    }
  }, [invoice, id, change, printInvoice, order, payments, config, ticketData])

  const handlePrint = useCallback(() => {
    doPrint()
  }, [doPrint])

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando recibo...
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-4rem)] gap-3 text-muted-foreground">
        <p className="text-sm">{error || "Recibo no encontrado"}</p>
        <Link href="/cajero" className="text-primary text-sm underline">Volver a cajero</Link>
      </div>
    )
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gray-100 flex flex-col items-center p-4">
      <div className="w-full max-w-[80mm] mb-4 flex items-center justify-between">
        <Link href="/cajero" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Volver
        </Link>
        <div className="flex items-center gap-2">
          {invoice.status !== "anulada" && (
            <button onClick={handleCancelInvoice}
              className="flex items-center gap-1.5 px-4 py-2 bg-red-100 text-red-700 rounded-lg text-sm font-semibold hover:bg-red-200 transition-colors">
              <XCircle className="h-4 w-4" />
              Anular
            </button>
          )}
          <button onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors">
            <Printer className="h-4 w-4" />
            Imprimir
          </button>
        </div>
      </div>
      <Receipt
        ref={receiptRef}
        invoice={invoice}
        order={order || undefined}
        payments={payments}
        change={change}
        config={config || undefined}
      />
      <PrinterSelectModal
        open={printerModalOpen}
        onClose={() => setPrinterModalOpen(false)}
        onSelected={() => {
          setPrinterModalOpen(false)
          doPrint()
        }}
      />
    </div>
  )
}

export default function ReciboPage() {
  return (
    <Suspense fallback={
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando recibo...
      </div>
    }>
      <ReciboContent />
    </Suspense>
  )
}
