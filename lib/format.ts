export const CURRENCY = "COP"

export const IVA_RATE = 0.19

export function formatCOP(value: number) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 }).format(value)
}

export const PAYMENT_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  tarjeta_debito: "Tarjeta débito",
  tarjeta_credito: "Tarjeta crédito",
  transferencia: "Transferencia",
  qr: "QR",
}
