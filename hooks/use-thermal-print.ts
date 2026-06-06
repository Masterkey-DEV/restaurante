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
  const printTicket = useCallback(async (data: PrintData, autoClose = true) => {
    const w = openPrintWindow(data)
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
      const [invoice, configRes] = await Promise.all([
        api.getInvoice(invoiceId) as Promise<any>,
        api.getConfig().catch(() => null),
      ])

      let payments: any[] = []
      try {
        payments = await api.getOrderPayments(invoice.order_id)
      } catch {}

      const config = configRes ? {
        business_name: configRes.business_name,
        nit: configRes.nit,
        address: configRes.address,
        phone: configRes.phone,
        invoice_prefix: configRes.invoice_prefix,
      } : undefined

      await printTicket({ invoice, payments, change, config })
    } catch (e) {
      console.error("Error al imprimir factura:", e)
    }
  }, [printTicket])

  return { printTicket, printInvoice }
}
