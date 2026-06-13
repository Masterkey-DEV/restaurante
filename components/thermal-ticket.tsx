"use client"

import { formatCOP, PAYMENT_LABELS, FORMATO_NUMERO } from "@/lib/format"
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

interface Payment {
  type: string
  amount: number
}

interface TicketData {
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
  order?: { table_number?: number | null; created_at?: string }
  payments?: Payment[]
  change?: number
  config?: {
    business_name?: string
    nit?: string
    address?: string
    phone?: string
    invoice_prefix?: string
  }
}

const IVA_LEYENDA = "No responsable del Impuesto sobre las Ventas – IVA"
const IVA_LEYENDA2 = "(Parágrafo 3°, artículo 437 del E.T.)"

function buildTicketHTML(data: TicketData): string {
  const { invoice: inv, order, payments, change, config } = data

  const displayName = config?.business_name || "Restaurante"
  const displayNit = config?.nit || "NIT pendiente"
  const displayAddress = config?.address || ""
  const displayPhone = config?.phone || ""

  const total = inv.total ?? 0

  const fmtDate = (d: string) => {
    const date = new Date(d)
    const day = String(date.getDate()).padStart(2, "0")
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const year = date.getFullYear()
    const hours = String(date.getHours()).padStart(2, "0")
    const minutes = String(date.getMinutes()).padStart(2, "0")
    return `${day}/${month}/${year} ${hours}:${minutes}`
  }

  const fmt = (v: number) => formatCOP(v)
  const num = (v: number) => FORMATO_NUMERO.format(v)

  let paymentHTML = ""
  if (payments && payments.length > 0) {
    paymentHTML = payments.map((p) =>
      `<div class="row"><span>${PAYMENT_LABELS[p.type] || p.type}</span><span class="tr">${fmt(p.amount)}</span></div>`
    ).join("")
    if (change !== undefined && change > 0) {
      paymentHTML += `<div class="row c-green b-t-dash pt-1 mt-1"><span class="b">Cambio</span><span class="tr b">${fmt(change)}</span></div>`
    }
  } else {
    paymentHTML = '<span class="muted">—</span>'
  }

  const itemsHTML = (inv.invoice_items || []).map((item) =>
    `<tr><td class="vtop truncate">${item.description || ""}</td><td class="vtop tc">${num(item.quantity)} x ${fmt(item.unit_price)}</td><td class="vtop tr">${fmt(item.subtotal)}</td></tr>`
  ).join("")

  const dianHTML = [
    inv.resolucion_dian ? `<div>Resolución DIAN: ${inv.resolucion_dian}</div>` : "",
    inv.fecha_resolucion ? `<div>Fecha Resolución: ${new Date(inv.fecha_resolucion).toLocaleDateString("es-CO")}</div>` : "",
    inv.rango_desde && inv.rango_hasta ? `<div>Rango: ${inv.rango_desde} a ${inv.rango_hasta}</div>` : "",
    inv.cufe ? `<div class="b mt-05">CUFE:</div><div class="break-all fs-9">${inv.cufe}</div>` : "",
    inv.track_id ? `<div class="b mt-05">TrackID:</div><div class="break-all fs-9">${inv.track_id}</div>` : "",
  ].filter(Boolean).join("")

  const qrHTML = inv.qr_code
    ? `<div class="qr-wrap"><img src="${inv.qr_code}" width="80" height="80" alt="QR"/></div>`
    : ""

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Factura - ${inv.invoice_number}</title>
<style>
  @page {
    margin: 0;
    size: 80mm auto;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    font-family: 'Courier New', 'Lucida Console', monospace;
    font-size: 11px;
    line-height: 1.4;
    width: 72mm;
    margin: 0 auto;
    padding: 3mm 4mm;
    color: #000;
    background: #fff;
  }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th, td { padding: 2px 0; text-align: left; }

  .tc { text-align: center; }
  .tr { text-align: right; }
  .tl { text-align: left; }
  .vtop { vertical-align: top; }
  .b { font-weight: bold; }
  .muted { color: #666; }
  .c-green { color: #166534; }
  .fs-9 { font-size: 9px; }
  .fs-10 { font-size: 10px; }
  .fs-lg { font-size: 14px; }
  .break-all { word-break: break-all; }
  .truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 35mm; display: inline-block; }
  .mt-05 { margin-top: 2px; }
  .mt-1 { margin-top: 4px; }
  .mb-1 { margin-bottom: 4px; }
  .mb-2 { margin-bottom: 8px; }
  .pt-1 { padding-top: 4px; }
  .py-1 { padding-top: 3px; padding-bottom: 3px; }

  .b-t { border-top: 1px dashed #999; }
  .b-b { border-bottom: 1px dashed #999; }
  .b-t-dash { border-top: 1px dashed #999; }
  .b-2 { border-top: 2px double #999; }
  .sep { border-top: 1px dashed #999; margin: 6px 0; }

  .row { display: flex; justify-content: space-between; align-items: center; }
  .qr-wrap { display: flex; justify-content: center; margin-top: 6px; }
  .thankyou { text-align: center; font-size: 9px; color: #999; margin-top: 10px; }

  .w-10 { width: 10%; }
  .w-15 { width: 15%; }
  .w-25 { width: 25%; }

  @media print {
    body { width: 72mm; padding: 0 4mm; }
    @page { margin: 0; }
  }
</style>
</head>
<body>

<div class="tc mb-2">
  <div class="b fs-lg">${displayName}</div>
  <div>NIT: ${displayNit}</div>
  <div class="fs-10 b mt-05">${IVA_LEYENDA}</div>
  <div class="fs-10">${IVA_LEYENDA2}</div>
  ${displayAddress ? `<div>${displayAddress}</div>` : ""}
  ${displayPhone ? `<div>Tel: ${displayPhone}</div>` : ""}
  <div class="sep"></div>
  <div class="b">FACTURA No: ${inv.invoice_number}</div>
  <div class="muted">Fecha: ${fmtDate(inv.created_at)}</div>
  ${order?.table_number ? `<div>Mesa: ${order.table_number}</div>` : `<div class="muted">Mesa: —</div>`}
</div>

<div class="mb-1">
  <div><span class="b">Cliente:</span> ${inv.customer_name || "Consumidor Final"}</div>
  <div><span class="b">NIT:</span> ${inv.customer_document_number || "222222222"}</div>
  ${inv.customer_email ? `<div class="fs-10 muted">${inv.customer_email}</div>` : ""}
</div>

<div class="sep"></div>

<table>
  <thead>
    <tr class="b b-b">
      <th class="tl">Producto</th>
      <th class="tc w-25">Cant</th>
      <th class="tr w-25">Valor</th>
    </tr>
  </thead>
  <tbody>
    ${itemsHTML}
  </tbody>
</table>

<div class="sep"></div>

<div>
  <div class="row b fs-lg"><span>TOTAL:</span><span class="tr">${fmt(total)}</span></div>
</div>

${payments && payments.length > 0 ? `
<div class="sep"></div>
<div>
  <div class="b mb-1">MEDIOS DE PAGO</div>
  ${paymentHTML}
</div>
` : ""}

${inv.cufe || inv.qr_code || dianHTML ? `
<div class="sep"></div>
<div class="muted">
  ${dianHTML}
</div>
${qrHTML}
` : ""}

<div class="thankyou">
  <div class="sep"></div>
  <div>¡Gracias por su compra!</div>
</div>

</body>
</html>`
}

export function openPrintWindow(data: TicketData): Window | null {
  const w = window.open("", "_blank")
  if (!w) return null
  w.document.write(buildTicketHTML(data))
  w.document.close()
  return w
}
