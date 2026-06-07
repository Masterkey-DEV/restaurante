"use client"

import { useEffect, useState, useRef, useCallback } from "react"
import { useParams, useSearchParams } from "next/navigation"
import { Loader2, Printer, ArrowLeft, Settings2, FileDown, FileCode } from "lucide-react"
import Link from "next/link"
import { api, facturasApi, type Invoice } from "@/lib/api"
import Receipt from "@/components/receipt"
import type { ReceiptHandle } from "@/components/receipt"
import { useThermalPrint } from "@/hooks/use-thermal-print"

interface FullInvoice extends Invoice {
  invoice_items?: {
    id?: string
    description?: string
    quantity: number
    unit_price: number
    subtotal: number
    iva_percentage?: number
    iva_amount?: number
  }[]
  customer_name?: string
  customer_document_type?: string
  customer_document_number?: string
  customer_email?: string
  cufe?: string
  qr_code?: string
  iva_total?: number
  impoconsumo_total?: number
  impuesto_bolsas_total?: number
  total_neto?: number
  total_lineas?: number
  track_id?: string
  resolucion_dian?: string
  fecha_resolucion?: string
  rango_desde?: string
  rango_hasta?: string
}

interface Payment {
  type: string
  amount: number
}

function ReciboContent() {
  const { id } = useParams<{ id: string }>()
  const searchParams = useSearchParams()
  const change = Number(searchParams.get("change") || 0)
  const autoPrint = searchParams.get("autoPrint") === "true"
  const [invoice, setInvoice] = useState<FullInvoice | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [config, setConfig] = useState<{ business_name?: string; nit?: string; address?: string; phone?: string; invoice_prefix?: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [printed, setPrinted] = useState(false)
  const receiptRef = useRef<ReceiptHandle>(null)
  const { printInvoice } = useThermalPrint()

  useEffect(() => {
    if (!id) return
    ;(api.getInvoice(id) as Promise<FullInvoice>)
      .then(async (inv) => {
        setInvoice(inv)
        try {
          const [pays, cfg] = await Promise.all([
            api.getOrderPayments(inv.order_id),
            api.getConfig().catch(() => null),
          ])
          setPayments(pays || [])
          if (cfg) setConfig({
            business_name: cfg.business_name,
            nit: cfg.nit,
            address: cfg.address,
            phone: cfg.phone,
            invoice_prefix: cfg.invoice_prefix,
          })
        } catch { /* no payments */ }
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

  const handlePrint = useCallback(async () => {
    if (!invoice) return
    if (receiptRef.current) {
      receiptRef.current.print()
    } else {
      await printInvoice(id, change)
    }
  }, [invoice, id, change, printInvoice])

  const handleDownloadPdf = useCallback(async () => {
    if (!invoice?.cufe || !invoice?.invoice_number) return
    try {
      const blob = await facturasApi.descargarPdf(invoice.invoice_number)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url; a.download = `${invoice.invoice_number}.pdf`
      a.click(); URL.revokeObjectURL(url)
    } catch { /* facturas API not available */ }
  }, [invoice])

  const handleDownloadXml = useCallback(async () => {
    if (!invoice?.cufe || !invoice?.invoice_number) return
    try {
      const blob = await facturasApi.descargarXml(invoice.invoice_number)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url; a.download = `${invoice.invoice_number}.xml`
      a.click(); URL.revokeObjectURL(url)
    } catch { /* facturas API not available */ }
  }, [invoice])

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
          {invoice.cufe && (
            <>
              <button onClick={handleDownloadPdf}
                title="Descargar PDF factura electrónica"
                className="flex items-center justify-center h-9 w-9 rounded-lg bg-green-100 text-green-700 hover:bg-green-200 transition-colors">
                <FileDown className="h-4 w-4" />
              </button>
              <button onClick={handleDownloadXml}
                title="Descargar XML firmado DIAN"
                className="flex items-center justify-center h-9 w-9 rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 transition-colors">
                <FileCode className="h-4 w-4" />
              </button>
            </>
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
        payments={payments}
        change={change}
        config={config || undefined}
      />
    </div>
  )
}

export default function ReciboPage() {
  return <ReciboContent />
}
