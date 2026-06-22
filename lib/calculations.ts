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
  total: number
}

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

export function generateInvoiceSummary(items: InvoiceItemInput[]): InvoiceSummary {
  const subtotal = calculateSubtotal(items)
  const { total: iva_total, breakdown: iva_breakdown } = calculateIVA(items)

  return {
    subtotal,
    iva_total,
    iva_breakdown,
    total: subtotal + iva_total,
  }
}
