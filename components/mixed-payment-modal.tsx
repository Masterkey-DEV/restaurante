"use client"

import { useState, useCallback, useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { formatCOP } from "@/lib/format"
import { Loader2, Plus, Trash2, ArrowLeftRight, WifiOff } from "lucide-react"

type MetodoPago = "Efectivo" | "Tarjeta débito" | "Tarjeta crédito" | "Transferencia" | "QR"

const METODOS: MetodoPago[] = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "QR"]
const PAYMENT_TOLERANCE = 0.01
const METHOD_TO_DB: Record<string, string> = {
  "Efectivo": "efectivo",
  "Tarjeta débito": "tarjeta_debito",
  "Tarjeta crédito": "tarjeta_credito",
  "Transferencia": "transferencia",
  "QR": "qr",
}

interface SplitRow {
  id: string
  method: MetodoPago
  amount: string
  reference: string
}

interface Props {
  open: boolean
  onClose: () => void
  total: number
  onConfirm: (splits: { type: string; amount: number; reference?: string }[]) => void
  processing: boolean
  isOffline?: boolean
}

let splitIdCounter = 0

function defaultSplit(total: number, method: MetodoPago = "Efectivo"): SplitRow {
  return { id: `s_${++splitIdCounter}`, method, amount: String(Math.round(total)), reference: "" }
}

export default function MixedPaymentModal({ open, onClose, total, onConfirm, processing, isOffline }: Props) {
  const [splits, setSplits] = useState<SplitRow[]>([defaultSplit(total)])
  const [error, setError] = useState("")
  const firstInputRef = useRef<HTMLInputElement>(null)

  // Auto-focus el primer input de monto al abrir el modal para que Enter funcione inmediatamente
  useEffect(() => {
    if (open) {
      // Pequeno delay para asegurar que el modal esta renderizado y el input disponible
      const t = setTimeout(() => firstInputRef.current?.focus(), 50)
      return () => clearTimeout(t)
    }
  }, [open])

  const splitTotal = splits.reduce((s, sp) => s + Math.max(0, Number(sp.amount) || 0), 0)
  const cambio = splitTotal > total ? splitTotal - total : 0
  const remaining = total - splitTotal

  const updateSplit = useCallback((id: string, field: keyof SplitRow, value: string) => {
    setSplits((prev) => prev.map((sp) => (sp.id === id ? { ...sp, [field]: value } : sp)))
    setError("")
  }, [])

  const addSplit = useCallback(() => {
    const last = splits[splits.length - 1]
    const m = last ? last.method : "Efectivo"
    setSplits((prev) => [...prev, defaultSplit(remaining > 0 ? remaining : 0, m)])
  }, [splits, remaining])

  const removeSplit = useCallback((id: string) => {
    setSplits((prev) => (prev.length > 1 ? prev.filter((sp) => sp.id !== id) : prev))
  }, [])

  const handleConfirm = () => {
    let parsed = splits.map((sp) => ({ type: METHOD_TO_DB[sp.method], amount: Number(sp.amount), reference: sp.reference || undefined }))
    const sum = parsed.reduce((s, p) => s + p.amount, 0)

    if (sum <= 0) {
      setError("Debe ingresar al menos un pago con monto mayor a 0")
      return
    }

    const valid = parsed.filter((p) => p.amount > 0)
    if (valid.length === 0) {
      setError("Debe ingresar al menos un pago con monto mayor a 0")
      return
    }

    if (sum + PAYMENT_TOLERANCE < total) {
      setError(`Falta dinero: ${formatCOP(total - sum)}`)
      return
    }

    onConfirm(valid)
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !processing) {
            // Evitar confirmar si el foco esta en un boton (Cancelar, Agregar, Eliminar)
            const target = e.target as HTMLElement
            if (target.tagName === "BUTTON" || target.closest("button")) return
            e.preventDefault()
            handleConfirm()
          }
        }}>
        <div className="p-5 border-b border-border">
          <h2 className="text-base font-bold">Pago mixto</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Total: <span className="font-semibold text-foreground">{formatCOP(total)}</span>
            {splitTotal > 0 && (
              <span className="ml-2">
                — Recibido: <span className={cn("font-semibold", cambio > 0 ? "text-green-600" : Math.abs(remaining) < 1 ? "text-green-600" : "text-amber-600")}>{formatCOP(splitTotal)}</span>
                {cambio > 0 && (
                  <span className="ml-1 text-green-600 font-semibold">(vuelto {formatCOP(cambio)})</span>
                )}
                {Math.abs(remaining) > 1 && !cambio && <span className="ml-1 text-muted-foreground">(falta {formatCOP(remaining)})</span>}
              </span>
            )}
          </p>
        </div>

        {cambio > 0 && (
          <div className="mx-5 mt-3 px-4 py-3 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3">
            <ArrowLeftRight className="h-5 w-5 text-green-600 shrink-0" />
            <div>
              <p className="text-sm font-bold text-green-700">Vuelto a devolver</p>
              <p className="text-2xl font-black text-green-600 tabular-nums">{formatCOP(cambio)}</p>
            </div>
          </div>
        )}

        {isOffline && (
          <div className="mx-5 mt-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-3">
            <WifiOff className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <p className="text-sm font-bold text-amber-700">Modo offline</p>
              <p className="text-xs text-amber-600">Solo pagos en efectivo disponibles sin conexión</p>
            </div>
          </div>
        )}

        <div className="p-5 space-y-3 max-h-72 overflow-auto">
          {splits.map((sp, idx) => (
            <div key={sp.id} className="flex items-start gap-2">
              <div className="flex-1 space-y-1">
                <div className="flex gap-1.5">
                  <select value={sp.method} onChange={(e) => updateSplit(sp.id, "method", e.target.value)}
                    className="flex-1 h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50">
                    {METODOS.map((m) => (
                      <option key={m} value={m} disabled={isOffline && m !== "Efectivo"}>
                        {m}{isOffline && m !== "Efectivo" ? " (sin conexión)" : ""}
                      </option>
                    ))}
                  </select>
                  <input type="number" value={sp.amount}
                    ref={idx === 0 ? firstInputRef : undefined}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val.startsWith("-")) return
                      updateSplit(sp.id, "amount", val)
                    }}
                    onKeyDown={(e) => { if (e.key === "-") e.preventDefault() }}
                    placeholder="Monto" min={0}
                    className="w-28 h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50 text-right" />
                  <button onClick={() => removeSplit(sp.id)} disabled={splits.length <= 1}
                    className="h-8 w-8 flex items-center justify-center rounded-lg border border-border hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {sp.method === "Transferencia" && (
                  <input type="text" value={sp.reference} onChange={(e) => updateSplit(sp.id, "reference", e.target.value)}
                    placeholder="Referencia de transferencia" maxLength={100}
                    className="w-full h-7 px-2 text-xs rounded border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                )}
              </div>
              <span className="text-xs text-muted-foreground mt-1.5 w-5 shrink-0 text-center">{idx + 1}</span>
            </div>
          ))}

          <button onClick={addSplit} disabled={splits.length >= 5}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-dashed border-border text-sm text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-30">
            <Plus className="h-3.5 w-3.5" /> Agregar método de pago
          </button>
        </div>

        {error && <p className="px-5 pb-1 text-xs text-destructive">{error}</p>}

        <div className="px-5 pb-5 flex gap-2">
          <button onClick={onClose} disabled={processing}
            className="flex-1 py-2.5 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">
            Cancelar
          </button>
          <button onClick={handleConfirm} disabled={processing || splitTotal <= 0 || splitTotal + PAYMENT_TOLERANCE < total}
            className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {processing && <Loader2 className="h-4 w-4 animate-spin" />}
            {processing ? "Procesando..." : `Cobrar ${formatCOP(Math.min(splitTotal, total))}`}
          </button>
        </div>
      </div>
    </div>
  )
}