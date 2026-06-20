"use client"

import { useCallback } from "react"
import { openPrintWindow } from "@/components/thermal-ticket"
import { api } from "@/lib/api"
import type { Invoice } from "@/lib/api"

interface PrintData {
  invoice: Invoice & {
    invoice_items?: any[]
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
  order?: { table_number?: number | null }
  payments?: { type: string; amount: number }[]
  change?: number
  config?: {
    business_name?: string
    nit?: string
    address?: string
    phone?: string
    invoice_prefix?: string
  }
}

export function useThermalPrint() {
  const printTicket = useCallback(async (data: PrintData, autoClose = true, paperSize?: "58mm" | "80mm") => {
    const w = openPrintWindow(data, paperSize)
    if (!w) return

    if (autoClose) {
      w.onload = () => {
        w.focus()
        setTimeout(() => {
          w.print()
          setTimeout(() => w.close(), 500)
        }, 300)
      }
    }
  }, [])

  const printInvoice = useCallback(async (
    invoiceId: string,
    change?: number
  ) => {
    try {
      const invoice = await api.getInvoice(invoiceId) as any
      if (!invoice) return

      const [configRes, order] = await Promise.all([
        api.getConfig().catch(() => null),
        api.getOrder(invoice.order_id).catch(() => null),
      ])

      let payments: any[] = []
      try {
        payments = await api.getOrderPayments(invoice.order_id)
      } catch {}

      if (order?.order_items && invoice.invoice_items) {
        for (const item of invoice.invoice_items) {
          if (!item.description) {
            const match = order.order_items.find(
              (oi: any) => oi.unit_price === item.unit_price && oi.quantity === item.quantity
            )
            if (match) item.description = match.products?.name
          }
        }
      }

      const config = configRes ? {
        business_name: configRes.business_name,
        nit: configRes.nit,
        address: configRes.address,
        phone: configRes.phone,
        invoice_prefix: configRes.invoice_prefix,
      } : undefined

      const orderData = order?.tables?.table_number
        ? { table_number: order.tables.table_number }
        : undefined

      await printTicket({ invoice, payments, change, config, order: orderData })
    } catch (e) {
      console.error("Error al imprimir factura:", e)
    }
  }, [printTicket])

  return { printTicket, printInvoice }
}
