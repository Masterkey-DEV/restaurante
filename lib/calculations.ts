export interface InvoiceItemInput {
  quantity: number
  unit_price: number
  iva_percentage?: number
  discount?: number
}

export interface IVABreakdown {
  base: number
  percentage: number
  tax: number
}

export interface InvoiceSummary {
  subtotal: number
  iva_total: number
  iva_breakdown: IVABreakdown[]
  impoconsumo_total: number
  impuesto_bolsas_total: number
  total_neto: number
  total: number
  total_lineas: number
}

const IVA_RATE = 0.19
const IMPOCONSUMO_RATE = 0.08
const BAG_TAX_UNIT = 50

export function calculateSubtotal(items: InvoiceItemInput[]): number {
  return items.reduce((sum, item) => {
    const lineTotal = item.quantity * item.unit_price
    const discount = item.discount ? lineTotal * (item.discount / 100) : 0
    return sum + lineTotal - discount
  }, 0)
}

export function calculateIVA(items: InvoiceItemInput[]): { total: number; breakdown: IVABreakdown[] } {
  const groups = new Map<number, number>()
  for (const item of items) {
    const pct = item.iva_percentage ?? 19
    const lineBase = item.quantity * item.unit_price
    const discount = item.discount ? lineBase * (item.discount / 100) : 0
    const base = lineBase - discount
    groups.set(pct, (groups.get(pct) ?? 0) + base)
  }
  const breakdown: IVABreakdown[] = []
  let total = 0
  for (const [percentage, base] of groups) {
    const tax = base * (percentage / 100)
    breakdown.push({ base, percentage, tax })
    total += tax
  }
  return { total, breakdown }
}

export function calculateImpoconsumo(items: InvoiceItemInput[], rate: number = IMPOCONSUMO_RATE): number {
  return items.reduce((sum, item) => {
    const lineTotal = item.quantity * item.unit_price
    const discount = item.discount ? lineTotal * (item.discount / 100) : 0
    return sum + (lineTotal - discount) * rate
  }, 0)
}

export function calculateBagTax(bagCount: number, unitPrice: number = BAG_TAX_UNIT): number {
  return bagCount * unitPrice
}

export function calculateTotalNeto(subtotal: number, ivaTotal: number, impoconsumo?: number, bagTax?: number): number {
  return subtotal + ivaTotal + (impoconsumo ?? 0) + (bagTax ?? 0)
}

export function calculateTotalLines(items: unknown[]): number {
  return items.length
}

export function generateInvoiceSummary(
  items: InvoiceItemInput[],
  options?: { impoconsumoRate?: number; bagCount?: number; bagUnitPrice?: number }
): InvoiceSummary {
  const subtotal = calculateSubtotal(items)
  const { total: iva_total, breakdown: iva_breakdown } = calculateIVA(items)
  const impoconsumo_total = calculateImpoconsumo(items, options?.impoconsumoRate)
  const impuesto_bolsas_total = calculateBagTax(options?.bagCount ?? 0, options?.bagUnitPrice)
  const total_neto = calculateTotalNeto(subtotal, iva_total, impoconsumo_total, impuesto_bolsas_total)
  const total_lineas = calculateTotalLines(items)

  return {
    subtotal,
    iva_total,
    iva_breakdown,
    impoconsumo_total,
    impuesto_bolsas_total,
    total_neto,
    total: total_neto,
    total_lineas,
  }
}
