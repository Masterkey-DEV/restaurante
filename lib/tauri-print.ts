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
  discount: number
  delivery_fee?: number
  container_fee?: number
  total: number
  payments: { type: string; amount: number; reference?: string }[]
  change: number
  open_drawer?: boolean
  width_chars?: number
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI__" in window
}

export function tauriErrorMessage(e: unknown): string {
  if (typeof e === "string") return e
  if (e instanceof Error) return e.message
  return String(e || "Error desconocido")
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

export async function getKitchenPrinter(): Promise<PrinterConfig | null> {
  if (!isTauri()) return null
  return getInvoke()<PrinterConfig | null>("get_kitchen_printer")
}

export async function setKitchenPrinter(config: PrinterConfig): Promise<void> {
  if (!isTauri()) return
  return getInvoke()("set_kitchen_printer", { config })
}

export async function testKitchenPrinter(config: PrinterConfig): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()<PrintResult>("test_kitchen_printer", { config })
}

export async function checkKitchenPrinterStatus(): Promise<string | null> {
  if (!isTauri()) return null
  return getInvoke()<string | null>("check_kitchen_printer_status")
}

export async function syncKitchenPrinter(): Promise<void> {
  if (!isTauri()) return
  return getInvoke()("sync_kitchen_printer_from_db")
}

export interface PrintResult {
  success: boolean
  message: string
  paper?: "ok" | "low" | "out" | null
}

export async function printInvoiceNative(payload: PrintPayload): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()<PrintResult>("print_invoice", { payload })
}

export interface KitchenPrintPayload {
  business_name?: string
  nit?: string
  address?: string
  phone?: string
  order_number: string
  created_at: string
  table_number?: string | null
  customer_name?: string
  notes?: string
  accompaniments?: string
  items: { name: string; quantity: number; notes?: string; principle?: string; soup?: string }[]
  width_chars?: number
}

export type PrinterConfig =
  | { type: "usb"; name: string }
  | { type: "tcp"; ip: string; port: number }

export interface KitchenOrderLike {
  id: string
  orderNumber: string
  tableLabel: string
  createdAt: string
  notes?: string
  accompaniments?: string
  items: { name?: string; quantity: number; notes?: string; principle?: string; soup?: string }[]
}

export async function printKitchenOrderNative(payload: KitchenPrintPayload): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()<PrintResult>("print_kitchen_order", { payload })
}

export async function printTestPage(printerName?: string): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()<PrintResult>("print_test_page", { printer_name: printerName })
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
    accompaniments: order.accompaniments,
    items: order.items.map((item) => ({
      name: item.name || "Producto",
      quantity: item.quantity,
      notes: item.notes,
      principle: item.principle,
      soup: item.soup,
    })),
    width_chars: widthChars,
  }
}

function sanitizeMoney(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

function sanitizeQty(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 1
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
    invoice_number: inv.invoice_number || "",
    created_at: inv.created_at || new Date().toISOString(),
    table_number: data.order?.table_number ?? null,
    customer_name: inv.customer_name || undefined,
    customer_document_number: inv.customer_document_number || undefined,
    items: (inv.invoice_items || []).map((item) => ({
      description: item.description?.trim() || "Producto",
      quantity: sanitizeQty(item.quantity),
      unit_price: sanitizeMoney(item.unit_price),
      subtotal: sanitizeMoney(item.subtotal),
    })),
    subtotal: sanitizeMoney(inv.subtotal ?? inv.total ?? 0),
    iva: sanitizeMoney(inv.iva_total ?? 0),
    discount: sanitizeMoney(inv.discount ?? 0),
    delivery_fee: sanitizeMoney(data.invoice.delivery_fee ?? data.order?.delivery_fee ?? 0),
    container_fee: sanitizeMoney(data.invoice.container_fee ?? data.order?.container_fee ?? 0),
    total: sanitizeMoney(inv.total ?? 0),
    payments: (data.payments || [])
      .filter((p) => p && typeof p.type === "string")
      .map((p) => ({ type: p.type, amount: sanitizeMoney(p.amount), reference: p.reference })),
    change: sanitizeMoney(data.change),
    open_drawer: true,
    width_chars: widthChars,
  }
}

export function buildTicketData(
  data: TicketData,
  widthChars = 48
): TicketData {
  // Reutiliza la misma estructura para el fallback de navegador.
  // Se sanitiza levemente para evitar nulls en el HTML.
  const inv = data.invoice
  return {
    invoice: {
      ...inv,
      invoice_items: (inv.invoice_items || []).map((item) => ({
        ...item,
        description: item.description?.trim() || "Producto",
        quantity: sanitizeQty(item.quantity),
        unit_price: sanitizeMoney(item.unit_price),
        subtotal: sanitizeMoney(item.subtotal),
      })),
      total: sanitizeMoney(inv.total ?? 0),
      subtotal: sanitizeMoney(inv.subtotal ?? inv.total ?? 0),
      iva_total: sanitizeMoney(inv.iva_total ?? 0),
      discount: sanitizeMoney(inv.discount ?? 0),
    },
    order: data.order,
    payments: (data.payments || [])
      .filter((p) => p && typeof p.type === "string")
      .map((p) => ({ type: p.type, amount: sanitizeMoney(p.amount) })),
    change: sanitizeMoney(data.change),
    config: data.config,
  }
}

export function fallbackBrowserPrint(data: TicketData, autoClose = true) {
  const w = openPrintWindow(buildTicketData(data))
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

// ── Daily report ────────────────────────────────────────────────────────

export interface DailyReportPayload {
  date: string
  total: number
  count: number
  avg_ticket: number
  cashiers: { name: string; total: number; count: number; opening_amount?: number }[]
  top_products: { name: string; quantity: number }[]
  payment_breakdown: {
    cash: number
    card: number
    transfer: number
    other: number
    tiquetera: number
  }
  business_name: string
  nit: string
  opening_amount: number
}

export async function printDailyReportNative(payload: DailyReportPayload): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  if (!payload || typeof payload.total !== "number" || typeof payload.count !== "number") {
    throw new Error("Datos del reporte incompletos. Verificá que haya ventas en la fecha seleccionada.")
  }
  console.log("[tauri-print] printDailyReportNative payload:", payload)
  return getInvoke()<PrintResult>("print_daily_report", { payload })
}

export async function printDailyReportTest(): Promise<PrintResult> {
  if (!isTauri()) throw new Error("No estás en la app de escritorio")
  return getInvoke()<PrintResult>("print_test_report")
}


