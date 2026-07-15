"use client"

import { forwardRef, useImperativeHandle, useEffect, useState } from "react"
import { apiOffline as api } from "@/lib/api-offline"
import { formatCOP, PAYMENT_LABELS, FORMATO_NUMERO } from "@/lib/format"
import { buildTicketHTML, type TicketData } from "@/components/thermal-ticket"
import type { RestaurantConfig } from "@/lib/types"
import type { Invoice } from "@/lib/types"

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
    delivery_fee?: number
    container_fee?: number
  }
  payments?: { type: string; amount: number; reference?: string }[]
  change?: number
  config?: Pick<RestaurantConfig, "business_name" | "nit" | "address" | "phone" | "invoice_prefix" | "logo_path">
}

export interface ReceiptHandle {
  print: (paperSize?: "58mm" | "80mm") => void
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
  const [config, setConfig] = useState<ReceiptData["config"] | null>(null)
  const inv = props.invoice

  useEffect(() => {
    api.getConfig().then((c) => setConfig(c)).catch(() => {})
  }, [])

  useImperativeHandle(ref, () => ({
    print: (paperSize?: "58mm" | "80mm") => {
      const w = window.open("", "_blank")
      if (!w) return
      const ticketData: TicketData = {
        invoice: inv,
        order: props.order,
        payments: props.payments,
        change: props.change,
        config: props.config,
      }
      const html = buildTicketHTML(ticketData, paperSize || "80mm")
      w.document.write(html)
      w.document.close()
      w.onload = () => {
        w.focus()
        setTimeout(() => {
          w.print()
          setTimeout(() => w.close(), 500)
        }, 300)
      }
    },
  }))

  const displayName = config?.business_name || props.config?.business_name || "Restaurante"
  const displayNit = config?.nit || props.config?.nit || "NIT pendiente"
  const displayAddress = config?.address || props.config?.address || ""
  const displayPhone = config?.phone || props.config?.phone || ""

  const total = inv.total ?? 0
  const ivaTotal = inv.iva_total ?? 0

  const logoPath = props.config?.logo_path || config?.logo_path
  const logoUrl = logoPath
    ? (logoPath.startsWith("http") ? logoPath : logoPath)
    : "/fondo.png"

  return (
    <div className="relative font-mono text-xs leading-relaxed max-w-[80mm] mx-auto bg-white text-black p-3">
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0 opacity-[0.08]">
        <img src={logoUrl} alt="" className="max-w-[75%] max-h-[75%] object-contain" />
      </div>
      <div className="relative z-10 text-center mb-2">
        <p className="text-lg font-bold">{displayName}</p>
        <p>NIT: {displayNit}</p>
        {ivaTotal > 0 && <>
          <p className="text-[10px] font-semibold mt-0.5">{IVA_LEYENDA}</p>
          <p className="text-[10px]">{IVA_LEYENDA2}</p>
        </>}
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
              <td className="align-top break-words">{item.description || ""}</td>
              <td className="text-center align-top">{FORMATO_NUMERO.format(item.quantity)} x {formatCOP(item.unit_price)}</td>
              <td className="text-right align-top">{formatCOP(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Separador />

      <div className="flex justify-between items-center text-sm">
        <span>Subtotal:</span>
        <span className="tabular-nums">{formatCOP(inv.subtotal ?? total)}</span>
      </div>

      {(inv.discount ?? 0) > 0 && (
        <div className="flex justify-between items-center text-sm text-green-700">
          <span>Descuento:</span>
          <span className="tabular-nums">-{formatCOP(inv.discount)}</span>
        </div>
      )}

      {((props.invoice.delivery_fee ?? props.order?.delivery_fee ?? 0)) > 0 && (
        <div className="flex justify-between items-center text-sm text-muted-foreground">
          <span>Domicilio:</span>
          <span className="tabular-nums">{formatCOP(props.invoice.delivery_fee ?? props.order?.delivery_fee ?? 0)}</span>
        </div>
      )}

      {((props.invoice.container_fee ?? props.order?.container_fee ?? 0)) > 0 && (
        <div className="flex justify-between items-center text-sm text-muted-foreground">
          <span>Recipiente:</span>
          <span className="tabular-nums">{formatCOP(props.invoice.container_fee ?? props.order?.container_fee ?? 0)}</span>
        </div>
      )}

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
                <span>{PAYMENT_LABELS[p.type] || p.type}{p.reference ? ` - ${p.reference}` : ""}</span>
                <span className="tabular-nums">{formatCOP(p.amount)}</span>
              </div>
            ))}
            {props.change !== undefined && (
              <div className="flex justify-between text-xs font-bold text-green-700 mt-1 pt-1 border-t border-dashed border-gray-400">
                <span>Cambio</span>
                <span>{formatCOP(props.change)}</span>
              </div>
            )}
          </div>
        </>
      )}

      <div className="text-center mt-3 text-[10px] text-gray-500">
        <Separador />
        <p>¡Gracias por su compra!</p>
        <p className="mt-1 text-sm font-bold text-black flex items-center justify-center gap-1">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
          </svg>
          320 7850354
        </p>
      </div>
    </div>
  )
})

export default Receipt
