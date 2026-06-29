"use client"

import { useEffect, useState } from "react"
import { Printer, Loader2 } from "lucide-react"
import {
  getPrinters,
  getDefaultPrinter,
  setDefaultPrinter,
  getKitchenPrinter,
  setKitchenPrinter,
} from "@/lib/tauri-print"

interface Props {
  open: boolean
  onSelected: () => void
  onClose: () => void
  printerKey?: "default" | "kitchen"
}

export default function PrinterSelectModal({ open, onSelected, onClose, printerKey = "default" }: Props) {
  const [printers, setPrinters] = useState<string[]>([])
  const [selected, setSelected] = useState("")
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const isKitchen = printerKey === "kitchen"
  const getStored = isKitchen ? getKitchenPrinter : getDefaultPrinter
  const setStored = isKitchen ? setKitchenPrinter : setDefaultPrinter
  const title = isKitchen ? "Seleccionar impresora de cocina" : "Seleccionar impresora"
  const description = isKitchen
    ? "Elegí la impresora que usará la cocina para imprimir comandas."
    : "Elegí la impresora térmica. Se usará para todas las facturas."

  useEffect(() => {
    if (!open) return
    setLoading(true)
    Promise.all([getPrinters(), getStored()])
      .then(([list, stored]) => {
        setPrinters(list)
        if (stored && list.includes(stored)) {
          setSelected(stored)
        } else if (list.length > 0) {
          setSelected(list[0])
        }
      })
      .finally(() => setLoading(false))
  }, [open])

  const handleSave = async () => {
    if (!selected) return
    setSaving(true)
    try {
      await setStored(selected)
      onSelected()
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-4">
          <Printer className="h-5 w-5 text-primary" />
          <h2 className="text-base font-bold">{title}</h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> Buscando impresoras...
          </div>
        ) : printers.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No se encontraron impresoras instaladas. Verificá que la impresora térmica esté encendida y conectada por USB.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{description}</p>
            <div className="max-h-60 overflow-auto border border-border rounded-lg divide-y divide-border">
              {printers.map((p) => (
                <label
                  key={p}
                  className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted transition-colors ${selected === p ? "bg-primary/10" : ""}`}
                >
                  <input
                    type="radio"
                    name="printer"
                    value={p}
                    checked={selected === p}
                    onChange={() => setSelected(p)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="text-sm">{p}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-2 mt-5">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={!selected || saving}
            className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar e imprimir
          </button>
        </div>
      </div>
    </div>
  )
}
