"use client"

import { formatCOP } from "@/lib/format"
import type { RestaurantConfig } from "@/lib/types"

interface Cashier {
  name: string
  total: number
  count: number
}

interface TopProduct {
  name: string
  quantity: number
}

interface PaymentBreakdown {
  cash: number
  card: number
  transfer: number
  other: number
  tiquetera: number
}

interface ReportPrintData {
  date: string
  total: number
  count: number
  cashiers: Cashier[]
  topProducts: TopProduct[]
  paymentBreakdown?: PaymentBreakdown
  config?: Partial<RestaurantConfig>
}

function fmtDate(dateStr: string) {
  const d = new Date(`${dateStr}T00:00:00`)
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })
}

function fmtDateTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
}

function buildReportHTML(data: ReportPrintData): string {
  const { config, date, total, count, cashiers, topProducts, paymentBreakdown } = data
  const fmt = (v: number) => formatCOP(v)
  const pm = paymentBreakdown

  const paymentRows = pm
    ? [
        { label: "Efectivo", value: pm.cash },
        { label: "Transferencia", value: pm.transfer },
        { label: "Tarjeta", value: pm.card },
        { label: "Otros", value: pm.other },
        { label: "Tiquetera", value: pm.tiquetera },
      ]
        .filter((p) => p.value > 0)
        .map(
          (p) => `
    <tr>
      <td>${p.label}</td>
      <td style="text-align:right">${fmt(p.value)}</td>
    </tr>`
        )
        .join("")
    : ""

  const rows = cashiers
    .map(
      (c) => `
    <tr>
      <td>${c.name}</td>
      <td style="text-align:center">${c.count}</td>
      <td style="text-align:right">${fmt(c.total)}</td>
    </tr>`
    )
    .join("")

  const topRows = topProducts
    .slice(0, 5)
    .map(
      (p, i) => `
    <tr>
      <td>${i + 1}. ${p.name}</td>
      <td style="text-align:right">${p.quantity}</td>
    </tr>`
    )
    .join("")

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>Reporte de Ventas</title>
<style>
  @page { margin: 0; }
  body { margin: 0; padding: 3mm 4mm; font-family: monospace; font-size: 9pt; width: 72mm; color: #000; }
  .center { text-align: center; }
  .name { font-size: 12pt; font-weight: bold; }
  .hr { border-top: 1px dashed #000; margin: 3mm 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 1mm 0; }
  th { text-align: left; border-bottom: 1px solid #000; }
  .totals td { padding-top: 2mm; font-weight: bold; }
  .footer { text-align: center; font-size: 8pt; margin-top: 4mm; }
</style>
</head>
<body>
  <div class="center name">${config?.business_name || "RestoPro"}</div>
  <div class="center">NIT: ${config?.nit || "—"}</div>
  ${config?.address ? `<div class="center">${config.address}</div>` : ""}
  ${config?.phone ? `<div class="center">Tel: ${config.phone}</div>` : ""}
  <div class="hr"></div>
  <div class="center" style="font-weight:bold">REPORTE DE VENTAS</div>
  <div class="center">${fmtDate(date)}</div>
  <div class="center" style="font-size:8pt">Impreso: ${fmtDateTime(new Date().toISOString())}</div>
  <div class="hr"></div>

  <table class="totals">
    <tr>
      <td>Total ventas</td>
      <td style="text-align:right">${fmt(total)}</td>
    </tr>
    <tr>
      <td>Total órdenes</td>
      <td style="text-align:right">${count}</td>
    </tr>
  </table>

  ${paymentRows ? `
  <div class="hr"></div>
  <div style="font-weight:bold; margin-bottom:1mm">VENTAS POR METODO DE PAGO</div>
  <table>${paymentRows}</table>
  ` : ""}

  <div class="hr"></div>
  <div style="font-weight:bold; margin-bottom:1mm">VENTAS POR CAJERO</div>
  <table>
    <thead><tr><th>Cajero</th><th style="text-align:center">#</th><th style="text-align:right">Total</th></tr></thead>
    <tbody>${rows || "<tr><td colspan=\"3\">Sin ventas</td></tr>"}</tbody>
  </table>

  <div class="hr"></div>
  <div style="font-weight:bold; margin-bottom:1mm">TOP PRODUCTOS</div>
  <table>
    <thead><tr><th>Producto</th><th style="text-align:right">Cant.</th></tr></thead>
    <tbody>${topRows || "<tr><td colspan=\"2\">Sin datos</td></tr>"}</tbody>
  </table>

  <div class="hr"></div>
  <div class="footer">Generado por RestoPro</div>
</body>
</html>`
}

export function printReport(data: ReportPrintData) {
  const w = window.open("", "_blank")
  if (!w) {
    alert("Permita las ventanas emergentes para imprimir el reporte")
    return
  }
  w.document.write(buildReportHTML(data))
  w.document.close()
  w.onload = () => {
    w.focus()
    setTimeout(() => {
      w.print()
      setTimeout(() => w.close(), 500)
    }, 300)
  }
}
