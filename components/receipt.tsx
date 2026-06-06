"use client"

import { forwardRef, useImperativeHandle, useRef, useEffect, useState } from "react"
import Image from "next/image"
import { api } from "@/lib/api"
import { formatCOP, PAYMENT_LABELS, FORMATO_NUMERO } from "@/lib/format"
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

interface IVABreakdownItem {
  base: number
  percentage: number
  tax: number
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

function Fila({ label, value, bold, big }: { label: string; value: string; bold?: boolean; big?: boolean }) {
  return (
    <div className="flex justify-between items-center">
      <span className={bold ? "font-bold" : ""}>{label}</span>
      <span className={`tabular-nums ${bold ? "font-bold" : ""} ${big ? "text-base" : ""}`}>{value}</span>
    </div>
  )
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
          <title>Factura - ${inv.invoice_number}</title>
          <style>
            @page { margin: 8mm; size: 80mm auto; }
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

  const docTypeLabel = (dt?: string) => {
    if (!dt) return ""
    const map: Record<string, string> = { CC: "C.C.", NIT: "NIT", CE: "C.E." }
    return map[dt] || dt
  }

  const ivaValue = inv.iva_total ?? inv.iva ?? 0
  const subtotal = inv.subtotal ?? 0
  const total = inv.total ?? 0
  const impoconsumo = inv.impoconsumo_total ?? 0
  const bagTax = inv.impuesto_bolsas_total ?? 0
  const totalNeto = inv.total_neto ?? total
  const totalLineas = inv.total_lineas ?? inv.invoice_items?.length ?? 0

  const mostrarImpoconsumo = impoconsumo > 0
  const mostrarBagTax = bagTax > 0

  return (
    <div ref={contentRef} className="font-mono text-xs leading-relaxed max-w-[80mm] mx-auto bg-white text-black p-3">
      <div className="text-center mb-2">
        <p className="text-lg font-bold">{displayName}</p>
        <p>NIT: {displayNit}</p>
        {displayAddress && <p>{displayAddress}</p>}
        {displayPhone && <p>Tel: {displayPhone}</p>}
        <Separador />
        <p className="font-bold">FACTURA ELECTRÓNICA DE VENTA</p>
        <p>No. {inv.invoice_number}</p>
        <p className="text-muted">
          {new Date(inv.created_at).toLocaleDateString("es-CO", {
            year: "numeric", month: "long", day: "numeric",
            hour: "2-digit", minute: "2-digit",
          })}
        </p>
        {props.order?.table_number && <p>Mesa: {props.order.table_number}</p>}
      </div>

      {isCustomerInvoice && (
        <div className="mb-2">
          <p className="font-bold">CLIENTE</p>
          <p>{inv.customer_name}</p>
          <p>{docTypeLabel(inv.customer_document_type)} {inv.customer_document_number}</p>
          {inv.customer_email && <p>{inv.customer_email}</p>}
        </div>
      )}

      <Separador />

      <table>
        <thead>
          <tr className="font-bold border-b border-dashed border-gray-400">
            <th className="w-8">Cant</th>
            <th>Descripción</th>
            <th className="text-right w-20">Total</th>
          </tr>
        </thead>
        <tbody>
          {(inv.invoice_items || []).map((item, idx) => (
            <tr key={item.id || idx}>
              <td className="align-top">{FORMATO_NUMERO.format(item.quantity)}x</td>
              <td className="truncate align-top">{item.description || "Producto"}</td>
              <td className="text-right align-top">{formatCOP(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Separador />

      <div className="space-y-1">
        <Fila label="Subtotal" value={formatCOP(subtotal)} />
        {!mostrarImpoconsumo && !mostrarBagTax && (
          <Fila label={`IVA (${subtotal > 0 ? Math.round(ivaValue / subtotal * 100) : 0}%)`} value={formatCOP(ivaValue)} />
        )}
        {mostrarImpoconsumo && <Fila label="Impoconsumo" value={formatCOP(impoconsumo)} />}
        {mostrarBagTax && <Fila label="Impuesto Bolsas" value={formatCOP(bagTax)} />}
        <Separador />
        <Fila label="TOTAL FACTURA NETO" value={formatCOP(totalNeto)} bold big />
        <div className="border-t-2 border-double border-gray-400 pt-1">
          <Fila label="TOTAL FACTURA" value={formatCOP(total)} bold big />
        </div>
      </div>

      <Separador />

      <div>
        <p className="font-bold mb-1">MEDIOS DE PAGO</p>
        {props.payments && props.payments.length > 0 ? (
          <>
            {props.payments.map((p, idx) => (
              <Fila key={idx} label={PAYMENT_LABELS[p.type] || p.type} value={formatCOP(p.amount)} />
            ))}
            {props.change !== undefined && props.change > 0 && (
              <div className="flex justify-between text-xs font-bold text-green-700 mt-1 pt-1 border-t border-dashed border-gray-400">
                <span>Cambio</span>
                <span>{formatCOP(props.change)}</span>
              </div>
            )}
          </>
        ) : (
          <p className="text-muted">—</p>
        )}
      </div>

      <Separador />

      <div>
        <p className="font-bold mb-1">RESUMEN IVA</p>
        <table>
          <thead>
            <tr className="border-b border-dashed border-gray-400 text-muted">
              <th className="text-left">Base</th>
              <th className="text-center">%</th>
              <th className="text-right">Impuesto</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{formatCOP(subtotal)}</td>
              <td className="text-center">{subtotal > 0 ? Math.round(ivaValue / subtotal * 100) : 0}%</td>
              <td className="text-right">{formatCOP(ivaValue)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <Separador />

      <div className="text-muted">
        <p className="font-bold text-foreground">INFORMACIÓN DIAN</p>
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

      <div className="text-center mt-3 text-[10px] text-gray-500">
        <Separador />
        <p>¡Gracias por su compra!</p>
        <p>Factura Electrónica de Venta</p>
        <p>generada por {displayName}</p>
      </div>
    </div>
  )
})

export default Receipt
