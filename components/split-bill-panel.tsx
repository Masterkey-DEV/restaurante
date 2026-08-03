"use client"

import { useState, useMemo } from "react"
import { X, Plus, Minus, CreditCard, Users, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatCOP } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { apiOffline as api } from "@/lib/api-offline"

interface SplitItem {
  id: string
  name: string
  quantity: number
  unit_price: number
}

interface Account {
  label: string
  payments: { type: string; amount: number; reference?: string }[]
}

const METHOD_TO_DB: Record<string, string> = {
  "Efectivo": "efectivo",
  "Tarjeta débito": "tarjeta_debito",
  "Tarjeta crédito": "tarjeta_credito",
  "Transferencia": "transferencia",
  "QR": "qr",
}

const METODOS = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "QR"]

interface Props {
  open: boolean
  onClose: () => void
  orderId: string
  items: SplitItem[]
  onSuccess: () => void
}

let accountCounter = 0

export function SplitBillPanel({ open, onClose, orderId, items, onSuccess }: Props) {
  const [accounts, setAccounts] = useState<Record<string, string[]>>({ A: [] })
  const [payments, setPayments] = useState<Record<string, { type: string; amount: number; reference: string }[]>>({})
  const [showPaymentRow, setShowPaymentRow] = useState<Record<string, boolean>>({})
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState("")

  const accountLabels = useMemo(() => Object.keys(accounts), [accounts])
  const nextLabel = String.fromCharCode(65 + accountLabels.length)

  const assignItem = (itemId: string, label: string) => {
    setAccounts((prev) => {
      const next = { ...prev }
      for (const key of Object.keys(next)) {
        next[key] = next[key].filter((id) => id !== itemId)
      }
      next[label] = [...(next[label] || []), itemId]
      return next
    })
  }

  const addAccount = () => {
    const label = String.fromCharCode(65 + Object.keys(accounts).length)
    setAccounts((prev) => ({ ...prev, [label]: [] }))
    setShowPaymentRow((prev) => ({ ...prev, [label]: false }))
  }

  const removeAccount = (label: string) => {
    if (Object.keys(accounts).length <= 2) return
    const unassigned = accounts[label]
    setAccounts((prev) => {
      const next = { ...prev }
      delete next[label]
      return next
    })
    setPayments((prev) => {
      const next = { ...prev }
      delete next[label]
      return next
    })
  }

  const togglePaymentRow = (label: string) => {
    setShowPaymentRow((prev) => ({ ...prev, [label]: !prev[label] }))
    if (!payments[label]) {
      const total = getAccountTotal(label)
      setPayments((prev) => ({
        ...prev,
        [label]: [{ type: "efectivo", amount: Math.round(total), reference: "" }],
      }))
    }
  }

  const updatePayment = (label: string, idx: number, field: string, value: string | number) => {
    setPayments((prev) => {
      const arr = [...(prev[label] || [])]
      arr[idx] = { ...arr[idx], [field]: value }
      return { ...prev, [label]: arr }
    })
  }

  const addPaymentSplit = (label: string) => {
    setPayments((prev) => ({
      ...prev,
      [label]: [...(prev[label] || []), { type: "efectivo", amount: 0, reference: "" }],
    }))
  }

  const removePaymentSplit = (label: string, idx: number) => {
    setPayments((prev) => {
      const arr = (prev[label] || []).filter((_, i) => i !== idx)
      return { ...prev, [label]: arr }
    })
  }

  const getAccountTotal = (label: string) => {
    const itemIds = accounts[label] || []
    return items
      .filter((i) => itemIds.includes(i.id))
      .reduce((s, i) => s + i.unit_price * i.quantity, 0)
  }

  const getAccountIva = (label: string) => {
    const itemIds = accounts[label] || []
    return items
      .filter((i) => itemIds.includes(i.id))
      .reduce((s, i) => s + i.unit_price * i.quantity * 0.08, 0)
  }

  const handlePayAll = async () => {
    setError("")
    const groups = accountLabels.map((label) => {
      const itemIds = accounts[label] || []
      const pmts = (payments[label] || [])
        .filter((p) => p.amount > 0)
        .map((p) => ({ type: p.type, amount: p.amount, reference: p.reference || undefined }))
      return { label, item_ids: itemIds, payments: pmts }
    })

    const allAssigned = items.every((item) => accountLabels.some((l) => (accounts[l] || []).includes(item.id)))
    if (!allAssigned) {
      setError("Todos los ítems deben estar asignados a una cuenta")
      return
    }

    const hasEmptyPayments = groups.some((g) => g.payments.length === 0 && g.item_ids.length > 0)
    if (hasEmptyPayments) {
      setError("Cada cuenta con ítems debe tener al menos un método de pago")
      return
    }

    setProcessing(true)
    try {
      const res = await api.splitBill({ order_id: orderId, groups })
      onSuccess()
      onClose()
    } catch (e: any) {
      setError(e.message || "Error al procesar el pago")
    } finally {
      setProcessing(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-3xl mx-4 max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-bold">Dividir cuenta</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {items.length} ítem{items.length !== 1 ? "s" : ""} · {accountLabels.length} cuenta{accountLabels.length !== 1 ? "s" : ""}
            </p>
          </div>
          <button onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-muted transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <div className="grid grid-cols-[1fr_repeat(auto-fit,minmax(100px,1fr))] gap-4">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Ítems</h3>
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-2 rounded-lg border border-border p-2.5 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.quantity} × {formatCOP(item.unit_price)} = {formatCOP(item.unit_price * item.quantity)}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {accountLabels.map((label) => {
                      const isActive = (accounts[label] || []).includes(item.id)
                      return (
                        <button
                          key={label}
                          onClick={() => assignItem(item.id, isActive ? accountLabels.find((l) => l !== label && (accounts[l] || []).includes(item.id)) || label : label)}
                          className={cn(
                            "h-7 w-7 rounded-md text-xs font-bold transition-colors",
                            isActive
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground hover:bg-muted/80",
                          )}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Cuentas</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {accountLabels.map((label) => {
                const total = getAccountTotal(label)
                const hasItems = (accounts[label] || []).length > 0
                return (
                  <div key={label} className={cn("rounded-xl border p-4", hasItems ? "border-border" : "border-dashed border-muted-foreground/30")}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                          {label}
                        </div>
                        <span className="text-sm font-semibold">Cuenta {label}</span>
                      </div>
                      {accountLabels.length > 2 && (
                        <button onClick={() => removeAccount(label)} className="text-muted-foreground hover:text-destructive transition-colors">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {hasItems ? (
                      <>
                        <div className="text-xs space-y-1 mb-3">
                          {(accounts[label] || []).map((itemId) => {
                            const item = items.find((i) => i.id === itemId)
                            if (!item) return null
                            return (
                              <div key={itemId} className="flex justify-between text-muted-foreground">
                                <span className="truncate">{item.quantity}x {item.name}</span>
                                <span>{formatCOP(item.unit_price * item.quantity)}</span>
                              </div>
                            )
                          })}
                        </div>
                        <div className="border-t border-border pt-2 mb-3">
                          <div className="flex justify-between text-sm font-bold">
                            <span>Total</span>
                            <span>{formatCOP(total)}</span>
                          </div>
                        </div>

                        <button
                          onClick={() => togglePaymentRow(label)}
                          className="w-full py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-muted transition-colors"
                        >
                          {showPaymentRow[label] ? "Ocultar pago" : "Método de pago"}
                        </button>

                        {showPaymentRow[label] && (
                          <div className="mt-2 space-y-1.5">
                            {(payments[label] || []).map((pmt, idx) => (
                              <div key={idx} className="flex gap-1">
                                <select
                                  value={pmt.type}
                                  onChange={(e) => updatePayment(label, idx, "type", METHOD_TO_DB[e.target.value] || e.target.value)}
                                  className="flex-1 h-7 text-xs rounded border border-border bg-background px-1"
                                >
                                  {METODOS.map((m) => (
                                    <option key={m} value={METHOD_TO_DB[m]}>{m}</option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  value={pmt.amount || ""}
                                  onChange={(e) => updatePayment(label, idx, "amount", Number(e.target.value))}
                                  className="w-20 h-7 text-xs rounded border border-border bg-background px-1 text-right"
                                  min={0}
                                />
                                <button
                                  onClick={() => removePaymentSplit(label, idx)}
                                  className="h-7 w-7 flex items-center justify-center rounded hover:bg-destructive/10 hover:text-destructive transition-colors"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                            <button
                              onClick={() => addPaymentSplit(label)}
                              className="w-full py-1 rounded text-xs text-muted-foreground border border-dashed border-border hover:border-primary/50 hover:text-primary transition-colors"
                            >
                              <Plus className="h-3 w-3 inline mr-1" />Agregar método
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground text-center py-4">Sin ítems</p>
                    )}
                  </div>
                )
              })}

              {accountLabels.length < 6 && (
                <button
                  onClick={addAccount}
                  className="rounded-xl border-2 border-dashed border-muted-foreground/30 p-4 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors min-h-[120px]"
                >
                  <Plus className="h-5 w-5" />
                  <span className="text-xs font-medium">Cuenta {nextLabel}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {error && <p className="px-5 pb-2 text-xs text-destructive">{error}</p>}

        <form onSubmit={(e) => { e.preventDefault(); handlePayAll(); }} className="p-5 border-t border-border flex justify-end gap-2 shrink-0">
          <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={processing}>
            {processing ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Procesando...</> : "Pagar cuentas divididas"}
          </Button>
        </form>
      </div>
    </div>
  )
}
