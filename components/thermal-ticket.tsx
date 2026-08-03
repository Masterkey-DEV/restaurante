"use client"

import { formatCOP, PAYMENT_LABELS, FORMATO_NUMERO } from "@/lib/format"
import type { Invoice } from "@/lib/types"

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
  reference?: string
}

export interface TicketData {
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
  order?: { table_number?: number | null; created_at?: string; delivery_fee?: number; container_fee?: number }
  payments?: Payment[]
  change?: number
  config?: {
    business_name?: string
    nit?: string
    address?: string
    phone?: string
    invoice_prefix?: string
    logo_path?: string
  }
}

const IVA_LEYENDA = "No responsable del Impuesto sobre las Ventas – IVA"
const IVA_LEYENDA2 = "(Parágrafo 3°, artículo 437 del E.T.)"
const WHATSAPP_ICON_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`

type PaperSize = "58mm" | "80mm"

function buildTicketHTML(data: TicketData, paperSize: PaperSize = "80mm"): string {
  const { invoice: inv, order, payments, change, config } = data

  const is58 = paperSize === "58mm"
  const pageWidth = is58 ? "58mm" : "80mm"
  const bodyWidth = is58 ? "48mm" : "72mm"
  const bodyPad = is58 ? "2mm 3mm" : "3mm 4mm"
  const fontSize = is58 ? "7pt" : "9pt"
  const headerFontSize = is58 ? "10pt" : "12pt"
  const smallFont = is58 ? "6pt" : "7pt"

  const displayName = config?.business_name || "Restaurante"
  const displayNit = config?.nit || "NIT pendiente"
  const displayAddress = config?.address || ""
  const displayPhone = config?.phone || ""

  const origin = typeof window !== "undefined" ? window.location.origin : ""
  const defaultWatermark = `${origin}/fondo.png`
  const configuredWatermark = config?.logo_path
    ? (config.logo_path.startsWith("http") ? config.logo_path : `${origin}${config.logo_path.startsWith("/") ? "" : "/"}${config.logo_path}`)
    : null
  const watermarkUrl = configuredWatermark || defaultWatermark

  const total = inv.total ?? 0
  const subtotal = inv.subtotal ?? total
  const ivaTotal = inv.iva_total ?? 0
  const impoconsumo = inv.impoconsumo_total ?? 0
  const impuestoBolsas = inv.impuesto_bolsas_total ?? 0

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

  const itemsHTML = (inv.invoice_items || []).map((item) => {
    const name = item.description || ""
    const qty = num(item.quantity)
    const price = fmt(item.unit_price)
    const lineTotal = fmt(item.subtotal)
    return `<tr>
  <td class="td-name">${name}</td>
  <td class="td-qty">${qty} x ${price}</td>
  <td class="td-total">${lineTotal}</td>
</tr>`
  }).join("\n")

  const paymentHTML = (payments || []).map((p) =>
    `<div class="pay-row">
  <span>${PAYMENT_LABELS[p.type] || p.type}${p.reference ? ` - ${p.reference}` : ""}</span>
  <span>${fmt(p.amount)}</span>
</div>`
  ).join("\n")

  const changeHTML = change !== undefined
    ? `<div class="pay-row change">
  <span>Cambio</span>
  <span>${fmt(change)}</span>
</div>`
    : ""

  const dianHTML = [
    inv.resolucion_dian ? `<div class="d-label">Resoluci\u00f3n DIAN</div><div>${inv.resolucion_dian}</div>` : "",
    inv.fecha_resolucion ? `<div class="d-label">Fecha Resoluci\u00f3n</div><div>${new Date(inv.fecha_resolucion).toLocaleDateString("es-CO")}</div>` : "",
    inv.rango_desde && inv.rango_hasta ? `<div class="d-label">Rango</div><div>${inv.rango_desde} a ${inv.rango_hasta}</div>` : "",
    inv.cufe ? `<div class="d-label">CUFE</div><div class="d-value">${inv.cufe}</div>` : "",
    inv.track_id ? `<div class="d-label">TrackID</div><div class="d-value">${inv.track_id}</div>` : "",
  ].filter(Boolean).join("\n")

  const qrSize = is58 ? 120 : 160
  const qrHTML = inv.qr_code
    ? `<div class="qr-wrap"><img src="${inv.qr_code}" width="${is58 ? 60 : 80}" height="${is58 ? 60 : 80}" alt="QR" style="image-rendering:pixelated;"/></div>`
    : ""

  const discountTotal = inv.discount ?? 0
  const deliveryFee = order?.delivery_fee ?? 0
  const containerFee = order?.container_fee ?? 0
  const taxRows = [
    `<div class="total-row"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>`,
  ]
  if (ivaTotal > 0) taxRows.push(`<div class="total-row"><span>IVA (19%)</span><span>${fmt(ivaTotal)}</span></div>`)
  if (discountTotal > 0) taxRows.push(`<div class="total-row" style="color:#15803d"><span>Descuento</span><span>-${fmt(discountTotal)}</span></div>`)
  if (deliveryFee > 0) taxRows.push(`<div class="total-row"><span>Domicilio</span><span>${fmt(deliveryFee)}</span></div>`)
  if (containerFee > 0) taxRows.push(`<div class="total-row"><span>Recipiente</span><span>${fmt(containerFee)}</span></div>`)
  if (impoconsumo > 0) taxRows.push(`<div class="total-row"><span>Impoconsumo</span><span>${fmt(impoconsumo)}</span></div>`)
  if (impuestoBolsas > 0) taxRows.push(`<div class="total-row"><span>Imp. bolsas</span><span>${fmt(impuestoBolsas)}</span></div>`)

  const addressLine = [displayAddress, displayPhone ? `Tel: ${displayPhone}` : ""].filter(Boolean).join(" | ")

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Factura - ${inv.invoice_number}</title>
<style>
  @page {
    margin: 0;
    size: ${pageWidth} 297mm;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html {
    width: ${pageWidth};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body {
    font-family: 'Courier New', 'Lucida Console', monospace;
    font-size: ${fontSize};
    line-height: 1.45;
    width: ${bodyWidth};
    margin: 0 auto;
    padding: ${bodyPad};
    color: #000;
    background: #fff;
    position: relative;
  }
  .watermark {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: -1;
    max-width: 75%;
    max-height: 75%;
    pointer-events: none;
    opacity: 0.08;
  }
  .watermark img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .qr-wrap img { image-rendering: pixelated; }

  .header { text-align: center; margin-bottom: ${is58 ? "2mm" : "3mm"}; }
  .header .name { font-size: ${headerFontSize}; font-weight: 700; letter-spacing: 0.5px; }
  .header .nit { font-size: ${smallFont}; margin-top: 1px; }
  .header .regimen { font-size: ${smallFont}; margin-top: 1px; }
  .header .contact { font-size: ${smallFont}; margin-top: 1px; color: #444; }

  .hr { border: none; border-top: 1px dashed #000; margin: ${is58 ? "1.5mm" : "2mm"} 0; }

  .info-grid { display: flex; justify-content: space-between; align-items: baseline; }
  .info-left { font-weight: 700; }
  .info-right { text-align: right; color: #444; font-size: ${smallFont}; }

  .customer { margin: ${is58 ? "1.5mm" : "2mm"} 0; font-size: ${smallFont}; }
  .customer .label { color: #555; }
  .customer .value { font-weight: 600; }

  table { width: 100%; border-collapse: collapse; font-size: inherit; }
  thead th {
    font-weight: 700;
    padding: ${is58 ? "1mm" : "1.5mm"} 0;
    border-bottom: 1px dashed #000;
    text-align: left;
  }
  thead th:last-child { text-align: right; }
  thead th:nth-child(2) { text-align: center; }
  tbody td { padding: ${is58 ? "0.8mm" : "1mm"} 0; vertical-align: top; border-bottom: 1px dotted #ddd; }
  tr:last-child td { border-bottom: none; }

  .td-name { word-break: break-word; padding-right: 2mm; line-height: 1.35; }
  .td-qty { text-align: center; white-space: nowrap; }
  .td-total { text-align: right; white-space: nowrap; }

  .totals { margin-top: ${is58 ? "1.5mm" : "2mm"}; }
  .total-row { display: flex; justify-content: space-between; align-items: center; padding: 0.5mm 0; font-size: ${smallFont}; }
  .total-row.final { border-top: 1px dashed #000; margin-top: 1mm; padding-top: 1.5mm; font-weight: 700; font-size: ${fontSize}; }

  .payments { margin-top: ${is58 ? "2mm" : "3mm"}; }
  .payments .pay-title { font-weight: 700; margin-bottom: 1mm; }
  .pay-row { display: flex; justify-content: space-between; align-items: center; padding: 0.5mm 0; }
  .pay-row.change { border-top: 1px dashed #000; margin-top: 1mm; padding-top: 1mm; font-weight: 700; }

  .dian-info { margin-top: ${is58 ? "2mm" : "3mm"}; font-size: ${smallFont}; color: #555; word-break: break-all; line-height: 1.35; }
  .dian-info .d-label { font-weight: 600; color: #333; margin-top: 1mm; }
  .dian-info .d-value { font-size: ${is58 ? "5pt" : "6pt"}; line-height: 1.35; margin-top: 0.5mm; }

  .qr-wrap { display: flex; justify-content: center; margin-top: ${is58 ? "2mm" : "3mm"}; }

  .footer { text-align: center; margin-top: ${is58 ? "2mm" : "3mm"}; padding-top: ${is58 ? "1.5mm" : "2mm"}; border-top: 1px dashed #000; font-size: ${smallFont}; color: #666; }
  .whatsapp { text-align: center; margin-top: ${is58 ? "1.5mm" : "2mm"}; font-size: ${fontSize}; font-weight: 700; }
  .whatsapp svg { width: ${is58 ? "5mm" : "6mm"}; height: ${is58 ? "5mm" : "6mm"}; vertical-align: middle; margin-right: 1mm; }

  body { position: relative; }
  body::before {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 70%;
    height: 0;
    padding-bottom: 70%;
    background: url('/logo-watermark.png') center/contain no-repeat;
    opacity: 0.08;
    filter: grayscale(100%);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    pointer-events: none;
    z-index: -1;
  }

  @media print {
    body { width: ${bodyWidth}; padding: ${bodyPad}; }
    @page { margin: 0; }
  }
</style>
</head>
<body>

<div class="watermark"><img src="${watermarkUrl}" alt="" /></div>

<div class="header">
  <div class="name">${displayName}</div>
  <div class="nit">NIT: ${displayNit}</div>
  ${ivaTotal > 0 ? `<div class="regimen">${IVA_LEYENDA}</div><div class="regimen">${IVA_LEYENDA2}</div>` : ""}
  ${addressLine ? `<div class="contact">${addressLine}</div>` : ""}
</div>

<div class="hr"></div>

<div class="info-grid">
  <div class="info-left">FACTURA No: ${inv.invoice_number}</div>
  <div class="info-right">${fmtDate(inv.created_at)}</div>
</div>
<div class="info-grid" style="margin-top:0.5mm;">
  <div class="info-left">Mesa: ${order?.table_number || "—"}</div>
</div>

<div class="customer">
  <span class="label">Cliente:</span> <span class="value">${inv.customer_name || "Consumidor Final"}</span><br/>
  <span class="label">NIT:</span> ${inv.customer_document_number || "222222222"}
  ${inv.customer_email ? `<br/><span class="label">Email:</span> ${inv.customer_email}` : ""}
</div>

<div class="hr"></div>

<table>
  <thead>
    <tr>
      <th>Producto</th>
      <th>Cant</th>
      <th>Valor</th>
    </tr>
  </thead>
  <tbody>
    ${itemsHTML}
  </tbody>
</table>

<div class="totals">
  ${taxRows.length > 0 ? taxRows.join("\n") : ""}
  <div class="total-row final">
    <span>TOTAL</span>
    <span>${fmt(total)}</span>
  </div>
</div>

${payments && payments.length > 0 ? `
<div class="hr"></div>
<div class="payments">
  <div class="pay-title">MEDIOS DE PAGO</div>
  ${paymentHTML}
  ${changeHTML}
</div>
` : ""}

${inv.cufe || inv.qr_code || inv.resolucion_dian ? `
<div class="hr"></div>
<div class="dian-info">
  ${dianHTML}
</div>
${qrHTML}
` : ""}

<div class="footer">
  \u00a1Gracias por su compra!
</div>
<div class="whatsapp">
  ${WHATSAPP_ICON_SVG} 320 7850354
</div>

</body>
</html>`
}

export { buildTicketHTML }
export function openPrintWindow(data: TicketData, paperSize: PaperSize = "80mm"): Window | null {
  const w = window.open("", "_blank")
  if (!w) return null
  w.document.write(buildTicketHTML(data, paperSize))
  w.document.close()
  return w
}

export function printKitchenOrder(data: {
  tableNumber?: string
  items: { name: string; quantity: number; notes?: string; principle?: string; soup?: string }[]
  notes?: string
  accompaniments?: string
  businessName?: string
  nit?: string
  address?: string
  phone?: string
}, paperSize: PaperSize = "80mm") {
  const w = window.open("", "_blank")
  if (!w) return

  const is58 = paperSize === "58mm"
  const pageWidth = is58 ? "58mm" : "80mm"
  const bodyWidth = is58 ? "48mm" : "72mm"
  const bodyPad = is58 ? "2mm 3mm" : "3mm 4mm"
  const fontSize = is58 ? "8pt" : "10pt"
  const headerFontSize = is58 ? "10pt" : "12pt"
  const smallFont = is58 ? "7pt" : "8pt"

  const now = new Date()
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
  const date = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`

  const itemsHTML = data.items.map((item) => {
    const extras = []
    if (item.principle) extras.push(`<div class="item-note">P: ${item.principle}</div>`)
    if (item.soup) extras.push(`<div class="item-note">S: ${item.soup}</div>`)
    if (item.notes) extras.push(`<div class="item-note">→ ${item.notes}</div>`)
    return `<tr>
  <td class="td-name"><span class="b">${item.name}</span>${extras.join("")}</td>
  <td class="td-qty">x ${item.quantity}</td>
</tr>`
  }).join("\n")

  const addressLine = [data.address, data.phone ? `Tel: ${data.phone}` : ""].filter(Boolean).join(" | ")

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Comando - Mesa ${data.tableNumber || "—"}</title>
<style>
  @page { margin: 0; size: ${pageWidth} 297mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html { width: ${pageWidth}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    font-family: 'Courier New', 'Lucida Console', monospace;
    font-size: ${fontSize};
    line-height: 1.45;
    width: ${bodyWidth};
    margin: 0 auto;
    padding: ${bodyPad};
    color: #000;
    background: #fff;
    position: relative;
  }
  .watermark {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: -1;
    max-width: 75%;
    max-height: 75%;
    pointer-events: none;
    opacity: 0.08;
  }
  .watermark img { max-width: 100%; max-height: 100%; object-fit: contain; }

  .header { text-align: center; margin-bottom: ${is58 ? "2mm" : "3mm"}; }
  .header .name { font-size: ${headerFontSize}; font-weight: 700; letter-spacing: 0.5px; }
  .header .nit { font-size: ${smallFont}; margin-top: 1px; }
  .header .contact { font-size: ${smallFont}; margin-top: 1px; color: #444; }

  .hr { border: none; border-top: 1px dashed #000; margin: ${is58 ? "1.5mm" : "2mm"} 0; }

  .title-section { text-align: center; margin: ${is58 ? "1.5mm" : "2mm"} 0; }
  .title-section .kitchen-title { font-size: ${is58 ? "11pt" : "14pt"}; font-weight: 700; }
  .title-section .meta { font-size: ${smallFont}; margin-top: 0.5mm; color: #444; }

  table { width: 100%; border-collapse: collapse; font-size: inherit; }
  thead th {
    font-weight: 700;
    padding: ${is58 ? "1mm" : "1.5mm"} 0;
    border-bottom: 1px dashed #000;
    text-align: left;
  }
  thead th:last-child { text-align: center; }
  tbody td { padding: ${is58 ? "0.8mm" : "1.2mm"} 0; vertical-align: top; border-bottom: 1px dotted #ddd; }
  tr:last-child td { border-bottom: none; }

  .td-name { word-break: break-word; padding-right: 2mm; }
  .td-qty { text-align: center; white-space: nowrap; font-weight: 700; font-size: ${is58 ? "9pt" : "11pt"}; }

  .item-note { font-size: ${is58 ? "6pt" : "7pt"}; color: #555; font-style: italic; margin-top: 0.5mm; padding-left: 1mm; }

  .notes-section { margin-top: ${is58 ? "2mm" : "3mm"}; font-size: ${smallFont}; color: #555; }
  .notes-section .notes-label { font-weight: 600; color: #333; }

  .footer { text-align: center; margin-top: ${is58 ? "2mm" : "3mm"}; padding-top: ${is58 ? "1.5mm" : "2mm"}; border-top: 1px dashed #000; font-size: ${smallFont}; color: #666; }

  @media print {
    body { width: ${bodyWidth}; padding: ${bodyPad}; }
    @page { margin: 0; }
  }
</style>
</head>
<body>

<div class="header">
  <div class="name">${data.businessName || "RESTAURANTE"}</div>
  ${data.nit ? `<div class="nit">NIT: ${data.nit}</div>` : ""}
  ${addressLine ? `<div class="contact">${addressLine}</div>` : ""}
</div>

<div class="hr"></div>

<div class="title-section">
  <div class="kitchen-title">COMANDO DE COCINA</div>
  <div class="meta">${date} ${time}</div>
  <div class="meta" style="font-size:${is58 ? "10px" : "12px"}; font-weight:700; color:#000; margin-top:0.5mm;">
    Mesa: ${data.tableNumber || "—"}
  </div>
</div>

<div class="hr"></div>

<table>
  <thead>
    <tr>
      <th>Producto</th>
      <th>Cant</th>
    </tr>
  </thead>
  <tbody>
    ${itemsHTML}
  </tbody>
</table>

${data.notes ? `
<div class="hr"></div>
<div class="notes-section">
  <span class="notes-label">Notas generales:</span>
  <div>${data.notes}</div>
</div>
` : ""}
${data.accompaniments ? `
<div class="hr"></div>
<div class="notes-section">
  <span class="notes-label">Acompañantes:</span>
  <div>${data.accompaniments}</div>
</div>
` : ""}

<div class="footer">
  \u00a1Gracias por su compra!
</div>

</body>
</html>`

  w.document.write(html)
  w.document.close()

  w.onload = () => {
    w.focus()
    setTimeout(() => {
      w.print()
      setTimeout(() => w.close(), 500)
    }, 300)
  }
}
