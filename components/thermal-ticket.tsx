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

function buildTicketHTML(data: TicketData): string {
  const { invoice: inv, order, payments, change, config } = data

  const displayName = config?.business_name || "Restaurante"
  const displayNit = config?.nit || "NIT pendiente"
  const displayAddress = config?.address || ""
  const displayPhone = config?.phone || ""

  const isCustomerInvoice = !!inv.customer_name
  const ivaValue = inv.iva_total ?? inv.iva ?? 0
  const subtotal = inv.subtotal ?? 0
  const total = inv.total ?? 0
  const impoconsumo = inv.impoconsumo_total ?? 0
  const bagTax = inv.impuesto_bolsas_total ?? 0
  const totalNeto = inv.total_neto ?? total
  const totalLineas = inv.total_lineas ?? inv.invoice_items?.length ?? 0
  const mostrarImpoconsumo = impoconsumo > 0
  const mostrarBagTax = bagTax > 0

  const docTypeLabel = (dt?: string) => {
    if (!dt) return ""
    const map: Record<string, string> = { CC: "C.C.", NIT: "NIT", CE: "C.E." }
    return map[dt] || dt
  }

  const dateStr = new Date(inv.created_at).toLocaleDateString("es-CO", {
    year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  })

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
    `<tr><td class="vtop">${num(item.quantity)}x</td><td class="vtop truncate">${item.description || "Producto"}</td><td class="vtop tr">${fmt(item.subtotal)}</td></tr>`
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

  const linesHTML = `<div class="row muted fs-9 mt-1"><span>Total líneas facturadas:</span><span class="tr">${totalLineas}</span></div>`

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
  ${displayAddress ? `<div>${displayAddress}</div>` : ""}
  ${displayPhone ? `<div>Tel: ${displayPhone}</div>` : ""}
  <div class="sep"></div>
  <div class="b">FACTURA ELECTRÓNICA DE VENTA</div>
  <div>No. ${inv.invoice_number}</div>
  <div class="muted">${dateStr}</div>
  ${order?.table_number ? `<div>Mesa: ${order.table_number}</div>` : ""}
</div>

${isCustomerInvoice ? `
<div class="mb-2">
  <div class="b">CLIENTE</div>
  <div>${inv.customer_name}</div>
  <div>${docTypeLabel(inv.customer_document_type)} ${inv.customer_document_number}</div>
  ${inv.customer_email ? `<div>${inv.customer_email}</div>` : ""}
</div>
` : ""}

<div class="sep"></div>

<table>
  <thead>
    <tr class="b b-b">
      <th class="tl" style="width:10%">Cant</th>
      <th class="tl">Descripción</th>
      <th class="tr" style="width:30%">Total</th>
    </tr>
  </thead>
  <tbody>
    ${itemsHTML}
  </tbody>
</table>

<div class="sep"></div>

<div style="padding: 0 0 2px 0;">
  <div class="row"><span>Subtotal</span><span class="tr">${fmt(subtotal)}</span></div>
  ${!mostrarImpoconsumo && !mostrarBagTax ? `<div class="row"><span>IVA (${subtotal > 0 ? Math.round(ivaValue / subtotal * 100) : 0}%)</span><span class="tr">${fmt(ivaValue)}</span></div>` : ""}
  ${mostrarImpoconsumo ? `<div class="row"><span>Impoconsumo</span><span class="tr">${fmt(impoconsumo)}</span></div>` : ""}
  ${mostrarBagTax ? `<div class="row"><span>Impuesto Bolsas</span><span class="tr">${fmt(bagTax)}</span></div>` : ""}
  <div class="sep"></div>
  <div class="row b fs-lg"><span>TOTAL FACTURA NETO</span><span class="tr">${fmt(totalNeto)}</span></div>
  <div class="b-2 pt-1">
    <div class="row b fs-lg"><span>TOTAL FACTURA</span><span class="tr">${fmt(total)}</span></div>
  </div>
</div>

<div class="sep"></div>

<div>
  <div class="b mb-1">MEDIOS DE PAGO</div>
  ${paymentHTML}
</div>

${linesHTML}

<div class="sep"></div>

<div>
  <div class="b mb-1">RESUMEN IVA</div>
  <table>
    <thead>
      <tr class="b-b muted">
        <th class="tl">Base</th>
        <th class="tc">%</th>
        <th class="tr">Impuesto</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${fmt(subtotal)}</td>
        <td class="tc">${subtotal > 0 ? Math.round(ivaValue / subtotal * 100) : 0}%</td>
        <td class="tr">${fmt(ivaValue)}</td>
      </tr>
    </tbody>
  </table>
</div>

<div class="sep"></div>

<div class="muted">
  <div class="b" style="color:#000">INFORMACIÓN DIAN</div>
  ${dianHTML}
</div>

${qrHTML}

<div class="thankyou">
  <div class="sep"></div>
  <div>¡Gracias por su compra!</div>
  <div>Factura Electrónica de Venta</div>
  <div>generada por ${displayName}</div>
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
