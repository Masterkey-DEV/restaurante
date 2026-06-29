import { openPrintWindow, type TicketData } from "@/components/thermal-ticket"

declare global {
  interface Window {
    __TAURI__?: {
      core?: {
        invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>
      }
    }
  }
}

function getInvoke() {
  const invoke = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined
  if (!invoke) throw new Error("Tauri no está disponible")
  return invoke
}

export interface PrintPayload {
  business_name: string
  nit: string
  address: string
  phone: string
  invoice_number: string
  created_at: string
  table_number?: number | null
  customer_name?: string
  customer_document_number?: string
  items: { description: string; quantity: number; unit_price: number; subtotal: number }[]
  subtotal: number
  iva: number
  total: number
  payments: { type: string; amount: number }[]
  change: number
  width_chars?: number
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI__" in window
}

export async function getPrinters(): Promise<string[]> {
  if (!isTauri()) return []
  return getInvoke()<string[]>("get_printers")
}

export async function getDefaultPrinter(): Promise<string | null> {
  if (!isTauri()) return null
  return getInvoke()<string | null>("get_default_printer")
}

export async function setDefaultPrinter(name: string): Promise<void> {
  if (!isTauri()) return
  return getInvoke()("set_default_printer", { name })
}

export async function getKitchenPrinter(): Promise<string | null> {
  if (!isTauri()) return null
  return getInvoke()<string | null>("get_kitchen_printer")
}

export async function setKitchenPrinter(name: string): Promise<void> {
  if (!isTauri()) return
  return getInvoke()("set_kitchen_printer", { name })
}

export async function printInvoiceNative(payload: PrintPayload): Promise<void> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()("print_invoice", { payload })
}

export interface KitchenPrintPayload {
  business_name: string
  nit: string
  address: string
  phone: string
  order_number: string
  created_at: string
  table_number?: string | null
  notes?: string
  items: { name: string; quantity: number; notes?: string }[]
  width_chars?: number
}

export interface KitchenOrderLike {
  id: string
  orderNumber: string
  tableLabel: string
  createdAt: string
  notes?: string
  items: { name?: string; quantity: number; notes?: string }[]
}

export async function printKitchenOrderNative(payload: KitchenPrintPayload): Promise<void> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()("print_kitchen_order", { payload })
}

export function buildKitchenPrintPayload(
  order: KitchenOrderLike,
  config?: { business_name?: string; nit?: string; address?: string; phone?: string },
  widthChars = 48
): KitchenPrintPayload {
  return {
    business_name: config?.business_name || "Restaurante",
    nit: config?.nit || "",
    address: config?.address || "",
    phone: config?.phone || "",
    order_number: order.orderNumber,
    created_at: order.createdAt,
    table_number: order.tableLabel,
    notes: order.notes,
    items: order.items.map((item) => ({
      name: item.name || "Producto",
      quantity: item.quantity,
      notes: item.notes,
    })),
    width_chars: widthChars,
  }
}

export function fallbackBrowserPrint(data: TicketData, autoClose = true) {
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
}

export function buildPrintPayload(
  data: TicketData,
  widthChars = 48
): PrintPayload {
  const inv = data.invoice
  return {
    business_name: data.config?.business_name || "Restaurante",
    nit: data.config?.nit || "",
    address: data.config?.address || "",
    phone: data.config?.phone || "",
    invoice_number: inv.invoice_number,
    created_at: inv.created_at,
    table_number: data.order?.table_number ?? null,
    customer_name: inv.customer_name,
    customer_document_number: inv.customer_document_number,
    items: (inv.invoice_items || []).map((item) => ({
      description: item.description || "Producto",
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.subtotal,
    })),
    subtotal: inv.subtotal ?? inv.total ?? 0,
    iva: inv.iva_total ?? 0,
    total: inv.total ?? 0,
    payments: data.payments || [],
    change: data.change || 0,
    width_chars: widthChars,
  }
}
