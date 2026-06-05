"use client"

import { forwardRef, useImperativeHandle, useRef, useCallback, useEffect, useState } from "react"
import Image from "next/image"
import { api } from "@/lib/api"
import { formatCOP, PAYMENT_LABELS } from "@/lib/format"
import type { RestaurantConfig } from "@/lib/types"
import type { Invoice } from "@/lib/api"

interface InvoiceItem {
  id?: string
  description?: string
  quantity: number
  unit_price: number
  subtotal: number
  iva_percentage?: number
  iva_amount?: number
}

interface ReceiptData {
  invoice: Invoice & {
    invoice_items?: InvoiceItem[]
    customer_name?: string
    customer_document_type?: string
    customer_document_number?: string
    customer_email?: string
    cufe?: string
    qr_code?: string
  }
  order?: {
    table_number?: number | null
    created_at?: string
  }
  payments?: { type: string; amount: number }[]
  config?: Pick<RestaurantConfig, "business_name" | "nit" | "address" | "phone" | "invoice_prefix">
}

export interface ReceiptHandle {
  print: () => void
}

const Receipt = forwardRef<ReceiptHandle, ReceiptData>(function Receipt(props, ref) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [config, setConfig] = useState<ReceiptData["config"] | null>(null)
  const inv = props.invoice
  const isCustomerInvoice = !!inv.customer_name

  useEffect(() => {
    api.getConfig().then((c) => setConfig(c)).catch(() => {})
  }, [])

  useImperativeHandle(ref, () => ({
    print: () => {
      const w = window.open("", "_blank")
      if (!w) return
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Recibo - ${inv.invoice_number}</title>
          <style>
            @page { margin: 10mm; size: 80mm auto; }
            body { font-family: 'Courier New', monospace; font-size: 12px; margin: 0; padding: 10px; color: #000; }
            table { width: 100%; border-collapse: collapse; }
            th, td { padding: 4px 0; text-align: left; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .border-b { border-bottom: 1px dashed #ccc; }
            .border-t { border-top: 1px dashed #ccc; }
            .font-bold { font-weight: bold; }
            .text-lg { font-size: 16px; }
            .mt-2 { margin-top: 8px; }
            .mb-2 { margin-bottom: 8px; }
            .py-1 { padding-top: 4px; padding-bottom: 4px; }
            .truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
            @media print { body { -webkit-print-color-adjust: exact; } }
          </style>
        </head>
        <body>
          ${contentRef.current?.innerHTML || ""}
          <script>window.print(); window.close();</script>
        </body>
        </html>
      `
      w.document.write(html)
      w.document.close()
    },
  }))

  const displayName = config?.business_name || (props.config?.business_name) || "Restaurante"
  const displayNit = config?.nit || props.config?.nit || "NIT pendiente"
  const displayAddress = config?.address || props.config?.address || ""
  const displayPhone = config?.phone || props.config?.phone || ""
  const displayPrefix = config?.invoice_prefix || props.config?.invoice_prefix || "INV"

  const docTypeLabel = (dt?: string) => {
    if (!dt) return ""
    const map: Record<string, string> = { CC: "C.C.", NIT: "NIT", CE: "C.E." }
    return map[dt] || dt
  }

  return (
    <div ref={contentRef} className="font-mono text-xs leading-relaxed max-w-[80mm] mx-auto bg-white text-black p-3">
      <div className="text-center mb-3">
        <p className="text-lg font-bold">{displayName}</p>
        <p>NIT: {displayNit}</p>
        {displayAddress && <p>{displayAddress}</p>}
        {displayPhone && <p>Tel: {displayPhone}</p>}
        <div className="border-t border-dashed border-gray-400 my-2" />
        <p className="font-bold">COMPROBANTE DE PAGO</p>
        <p>No. {inv.invoice_number}</p>
        <p>{new Date(inv.created_at).toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
        {props.order?.table_number && <p>Mesa: {props.order.table_number}</p>}
      </div>

      {isCustomerInvoice && (
        <div className="mb-2">
          <p className="font-bold">Cliente:</p>
          <p>{inv.customer_name}</p>
          <p>{docTypeLabel(inv.customer_document_type)} {inv.customer_document_number}</p>
          {inv.customer_email && <p>{inv.customer_email}</p>}
        </div>
      )}

      <div className="border-t border-dashed border-gray-400 py-1" />

      <table>
        <thead>
          <tr className="font-bold">
            <th className="w-8">Cant</th>
            <th>Descripción</th>
            <th className="text-right w-20">Total</th>
          </tr>
        </thead>
        <tbody>
          {(inv.invoice_items || []).map((item, idx) => (
            <tr key={item.id || idx}>
              <td className="align-top">{item.quantity}x</td>
              <td className="truncate align-top">{item.description || "Producto"}</td>
              <td className="text-right align-top">{formatCOP(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-dashed border-gray-400 py-1" />

      <table>
        <tbody>
          <tr>
            <td>Subtotal</td>
            <td className="text-right">{formatCOP(inv.subtotal)}</td>
          </tr>
          <tr>
            <td>IVA ({((inv.iva && inv.subtotal) ? (inv.iva / inv.subtotal * 100).toFixed(0) : "0")}%)</td>
            <td className="text-right">{formatCOP(inv.iva || 0)}</td>
          </tr>
          <tr className="font-bold text-base">
            <td>TOTAL</td>
            <td className="text-right">{formatCOP(inv.total)}</td>
          </tr>
        </tbody>
      </table>

      {props.payments && props.payments.length > 0 && (
        <div className="mt-2">
          <p className="font-bold">Forma de pago:</p>
          {props.payments.map((p, idx) => (
            <div key={idx} className="flex justify-between">
              <span>{PAYMENT_LABELS[p.type] || p.type}</span>
              <span>{formatCOP(p.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {inv.cufe && (
        <div className="mt-2 text-[9px] break-all">
          <p className="font-bold">CUFE:</p>
          <p>{inv.cufe}</p>
        </div>
      )}

      {inv.qr_code && (
        <div className="flex justify-center mt-2">
          <Image src={inv.qr_code} alt="QR" width={80} height={80} unoptimized />
        </div>
      )}

      <div className="text-center mt-3 text-[10px] text-gray-500">
        <div className="border-t border-dashed border-gray-400 mb-2" />
        <p>¡Gracias por su compra!</p>
        <p>Este documento es un comprobante interno</p>
        <p>generado por {displayName}</p>
      </div>
    </div>
  )
})

export default Receipt
