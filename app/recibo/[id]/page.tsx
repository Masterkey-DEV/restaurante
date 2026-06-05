"use client"

import { useEffect, useState, useRef } from "react"
import { useParams } from "next/navigation"
import { Loader2, Printer, ArrowLeft } from "lucide-react"
import Link from "next/link"
import { api, type Invoice } from "@/lib/api"
import Receipt from "@/components/receipt"
import type { ReceiptHandle } from "@/components/receipt"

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
}

interface Payment {
  type: string
  amount: number
}

export default function ReciboPage() {
  const { id } = useParams<{ id: string }>()
  const [invoice, setInvoice] = useState<FullInvoice | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const receiptRef = useRef<ReceiptHandle>(null)

  useEffect(() => {
    if (!id) return
    ;(api.getInvoice(id) as Promise<FullInvoice>)
      .then(async (inv) => {
        setInvoice(inv)
        try {
          const pays = await api.getOrderPayments(inv.order_id)
          setPayments(pays || [])
        } catch { /* no payments */ }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [id])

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
        <button onClick={() => receiptRef.current?.print()}
          className="flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors">
          <Printer className="h-4 w-4" />
          Imprimir
        </button>
      </div>
      <Receipt
        ref={receiptRef}
        invoice={invoice}
        payments={payments}
      />
    </div>
  )
}
