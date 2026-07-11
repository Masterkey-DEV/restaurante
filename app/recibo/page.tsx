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
  getKitchenPrinter,
  printInvoiceNative,
  buildPrintPayload,
  buildTicketData,
  fallbackBrowserPrint,
  printKitchenOrderNative,
  tauriErrorMessage,
  type KitchenPrintPayload,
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
  const [order, setOrder] = useState<{
    id?: string
    table_number?: number | null
    notes?: string
    created_at?: string
    delivery_fee?: number
    container_fee?: number
    items?: { name: string; quantity: number; notes?: string }[]
  } | null>(null)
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
            setOrder({
              id: ord.id,
              table_number: ord.tables?.table_number,
              notes: ord.notes,
              created_at: ord.created_at,
              delivery_fee: ord.delivery_fee,
              container_fee: ord.container_fee,
              items: ord.order_items?.map((oi) => ({
                name: oi.products?.name || "Producto",
                quantity: oi.quantity,
                notes: oi.notes,
              })),
            })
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
        const msg = tauriErrorMessage(e) || "Error al imprimir"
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

  const handlePrintKitchen = useCallback(async () => {
    if (!invoice || !order) return
    if (!isTauri()) {
      toast.error("La impresión de cocina solo está disponible en la app de escritorio")
      return
    }
    const payload: KitchenPrintPayload = {
      order_number: order.id?.slice(0, 8).toUpperCase() || invoice.invoice_number,
      created_at: order.created_at || invoice.created_at,
      table_number: order.table_number ? String(order.table_number) : undefined,
      customer_name: invoice.customer_name || undefined,
      notes: order.notes,
      items: order.items || [],
    }
    try {
      const kitchenConfig = await getKitchenPrinter()
      if (!kitchenConfig) {
        toast.warning("No hay impresora de cocina configurada. Configurala en la pantalla de Cocina.")
        return
      }
      const result = await printKitchenOrderNative(payload)
      if (result.success) {
        toast.success("Comanda enviada a cocina")
      } else {
        toast.warning(result.message || "La comanda no se pudo imprimir")
      }
    } catch (e: any) {
      toast.error(tauriErrorMessage(e) || "Error al enviar comanda a cocina")
    }
  }, [invoice, order])

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando recibo...
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div className="flex flex-col items-center justify-center h-full w-full gap-3 text-muted-foreground">
        <p className="text-sm">{error || "Recibo no encontrado"}</p>
        <Link href="/cajero" className="text-primary text-sm underline">Volver a cajero</Link>
      </div>
    )
  }

  return (
    <div className="h-full w-full overflow-auto bg-gray-100 flex flex-col items-center p-4">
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
          <button onClick={handlePrintKitchen}
            className="flex items-center gap-1.5 px-4 py-2 border-2 border-amber-200 bg-amber-50 text-amber-800 rounded-lg text-sm font-semibold hover:bg-amber-100 transition-colors">
            <Printer className="h-4 w-4" />
            Cocina
          </button>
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
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando recibo...
      </div>
    }>
      <ReciboContent />
    </Suspense>
  )
}
