"use client"

import { forwardRef, useImperativeHandle, useRef, useEffect, useState } from "react"
import Image from "next/image"
import { api } from "@/lib/api"
import { formatCOP, PAYMENT_LABELS, FORMATO_NUMERO } from "@/lib/format"
import type { RestaurantConfig } from "@/lib/types"
import type { Invoice } from "@/lib/api"

const IVA_LEYENDA = "No responsable del Impuesto sobre las Ventas – IVA"
const IVA_LEYENDA2 = "(Parágrafo 3°, artículo 437 del E.T.)"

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
  order?: {
    table_number?: number | null
    created_at?: string
  }
  payments?: { type: string; amount: number }[]
  change?: number
  config?: Pick<RestaurantConfig, "business_name" | "nit" | "address" | "phone" | "invoice_prefix">
}

export interface ReceiptHandle {
  print: () => void
}

function Separador() {
  return <div className="border-t border-dashed border-gray-400 my-2" />
}

function fmtDate(d: string) {
  const date = new Date(d)
  const day = String(date.getDate()).padStart(2, "0")
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${day}/${month}/${year} ${hours}:${minutes}`
}

const Receipt = forwardRef<ReceiptHandle, ReceiptData>(function Receipt(props, ref) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [config, setConfig] = useState<ReceiptData["config"] | null>(null)
  const inv = props.invoice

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
          <title>Factura - ${inv.invoice_number}</title>
          <style>
            @page { margin: 0; size: 80mm auto; }
            body { font-family: 'Courier New', monospace; font-size: 11px; margin: 0; padding: 8px; color: #000; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            th, td { padding: 3px 0; text-align: left; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .border-t { border-top: 1px dashed #999; }
            .border-b { border-bottom: 1px dashed #999; }
            .border-double-t { border-top: 3px double #999; }
            .font-bold { font-weight: bold; }
            .text-lg { font-size: 14px; }
            .text-sm { font-size: 9px; }
            .mt-1 { margin-top: 4px; }
            .mb-1 { margin-bottom: 4px; }
            .mt-2 { margin-top: 8px; }
            .mb-2 { margin-bottom: 8px; }
            .py-1 { padding-top: 3px; padding-bottom: 3px; }
            .truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
            .break-all { word-break: break-all; }
            .text-green { color: #166534; }
            .text-muted { color: #666; }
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

  const displayName = config?.business_name || props.config?.business_name || "Restaurante"
  const displayNit = config?.nit || props.config?.nit || "NIT pendiente"
  const displayAddress = config?.address || props.config?.address || ""
  const displayPhone = config?.phone || props.config?.phone || ""

  const total = inv.total ?? 0

  return (
    <div ref={contentRef} className="font-mono text-xs leading-relaxed max-w-[80mm] mx-auto bg-white text-black p-3">
      <div className="text-center mb-2">
        <p className="text-lg font-bold">{displayName}</p>
        <p>NIT: {displayNit}</p>
        <p className="text-[10px] font-semibold mt-0.5">{IVA_LEYENDA}</p>
        <p className="text-[10px]">{IVA_LEYENDA2}</p>
        {displayAddress && <p>{displayAddress}</p>}
        {displayPhone && <p>Tel: {displayPhone}</p>}
        <Separador />
        <p className="font-bold">FACTURA No: {inv.invoice_number}</p>
        <p className="text-muted">Fecha: {fmtDate(inv.created_at)}</p>
        <p>Mesa: {props.order?.table_number || "—"}</p>
      </div>

      <div className="mb-1">
        <p><span className="font-bold">Cliente:</span> {inv.customer_name || "Consumidor Final"}</p>
        <p><span className="font-bold">NIT:</span> {inv.customer_document_number || "222222222"}</p>
        {inv.customer_email && <p className="text-[10px] text-muted">{inv.customer_email}</p>}
      </div>

      <Separador />

      <table>
        <thead>
          <tr className="font-bold border-b border-dashed border-gray-400">
            <th className="text-left">Producto</th>
            <th className="text-center">Cant</th>
            <th className="text-right w-[30%]">Valor</th>
          </tr>
        </thead>
        <tbody>
          {(inv.invoice_items || []).map((item, idx) => (
            <tr key={item.id || idx}>
              <td className="truncate align-top">{item.description || ""}</td>
              <td className="text-center align-top">{FORMATO_NUMERO.format(item.quantity)} x {formatCOP(item.unit_price)}</td>
              <td className="text-right align-top">{formatCOP(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Separador />

      <div className="flex justify-between items-center text-base font-bold">
        <span>TOTAL:</span>
        <span>{formatCOP(total)}</span>
      </div>

      {props.payments && props.payments.length > 0 && (
        <>
          <Separador />
          <div>
            <p className="font-bold mb-1">MEDIOS DE PAGO</p>
            {props.payments.map((p, idx) => (
              <div key={idx} className="flex justify-between items-center">
                <span>{PAYMENT_LABELS[p.type] || p.type}</span>
                <span className="tabular-nums">{formatCOP(p.amount)}</span>
              </div>
            ))}
            {props.change !== undefined && props.change > 0 && (
              <div className="flex justify-between text-xs font-bold text-green-700 mt-1 pt-1 border-t border-dashed border-gray-400">
                <span>Cambio</span>
                <span>{formatCOP(props.change)}</span>
              </div>
            )}
          </div>
        </>
      )}

      {(inv.cufe || inv.qr_code || inv.resolucion_dian) && (
        <>
          <Separador />
          <div className="text-muted">
            {inv.resolucion_dian && <p>Resolución DIAN: {inv.resolucion_dian}</p>}
            {inv.fecha_resolucion && <p>Fecha Resolución: {new Date(inv.fecha_resolucion).toLocaleDateString("es-CO")}</p>}
            {inv.rango_desde && inv.rango_hasta && (
              <p>Rango: {inv.rango_desde} a {inv.rango_hasta}</p>
            )}
            {inv.cufe && (
              <>
                <p className="font-bold text-foreground mt-1">CUFE:</p>
                <p className="break-all text-[9px]">{inv.cufe}</p>
              </>
            )}
            {inv.track_id && (
              <>
                <p className="font-bold text-foreground mt-1">TrackID:</p>
                <p className="break-all text-[9px]">{inv.track_id}</p>
              </>
            )}
          </div>
          {inv.qr_code && (
            <div className="flex justify-center mt-2">
              <Image src={inv.qr_code} alt="QR" width={80} height={80} unoptimized />
            </div>
          )}
        </>
      )}

      <div className="text-center mt-3 text-[10px] text-gray-500">
        <Separador />
        <p>¡Gracias por su compra!</p>
      </div>
    </div>
  )
})

export default Receipt
