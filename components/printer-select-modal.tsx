"use client"

import { useEffect, useState } from "react"
import { Printer, Loader2, Wifi, Usb } from "lucide-react"
import { toast } from "sonner"
import {
  getPrinters,
  getDefaultPrinter,
  setDefaultPrinter,
  getKitchenPrinter,
  setKitchenPrinter,
  testKitchenPrinter,
  tauriErrorMessage,
  type PrinterConfig,
} from "@/lib/tauri-print"

interface Props {
  open: boolean
  onSelected: () => void
  onClose: () => void
  printerKey?: "default" | "kitchen"
}

export default function PrinterSelectModal({ open, onSelected, onClose, printerKey = "default" }: Props) {
  const [printers, setPrinters] = useState<string[]>([])
  const [mode, setMode] = useState<"usb" | "tcp">(() => (printerKey === "kitchen" ? "tcp" : "usb"))
  const [usbPrinter, setUsbPrinter] = useState("")
  const [ip, setIp] = useState("192.168.1.100")
  const [port, setPort] = useState("9100")
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const isKitchen = printerKey === "kitchen"
  const title = isKitchen ? "Configurar impresora de cocina" : "Seleccionar impresora"

  useEffect(() => {
    if (!open) return
    setLoading(true)

    const load = async () => {
      try {
        const list = await getPrinters()
        setPrinters(list)

        if (isKitchen) {
          const stored = await getKitchenPrinter()
          if (stored) {
            if (stored.type === "tcp") {
              setMode("tcp")
              setIp(stored.ip)
              setPort(String(stored.port))
            } else {
              setMode("usb")
              setUsbPrinter(stored.name)
              if (!list.includes(stored.name) && list.length > 0) {
                setUsbPrinter(list[0])
              }
            }
          } else if (list.length > 0) {
            setUsbPrinter(list[0])
          }
        } else {
          const stored = await getDefaultPrinter()
          if (stored && list.includes(stored)) {
            setUsbPrinter(stored)
          } else if (list.length > 0) {
            setUsbPrinter(list[0])
          }
        }
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [open, isKitchen])

  const handleTest = async () => {
    if (!isKitchen || mode !== "tcp") return
    const portNum = Number(port)
    if (!ip.trim() || !portNum || portNum <= 0 || portNum > 65535) {
      toast.error("Ingresá una IP y puerto válidos")
      return
    }
    setTesting(true)
    try {
      const config: PrinterConfig = { type: "tcp", ip: ip.trim(), port: portNum }
      const result = await testKitchenPrinter(config)
      if (result.success) {
        toast.success(result.message || "Conexión exitosa")
      } else {
        toast.warning(result.message || "No se pudo conectar")
      }
    } catch (e: any) {
      toast.error(tauriErrorMessage(e) || "Error al probar conexión")
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      if (isKitchen) {
        if (mode === "tcp") {
          const portNum = Number(port)
          if (!ip.trim() || !portNum || portNum <= 0 || portNum > 65535) {
            toast.error("Ingresá una IP y puerto válidos")
            return
          }
          const config: PrinterConfig = { type: "tcp", ip: ip.trim(), port: portNum }
          await setKitchenPrinter(config)
        } else {
          if (!usbPrinter) {
            toast.error("Seleccioná una impresora USB")
            return
          }
          const config: PrinterConfig = { type: "usb", name: usbPrinter }
          await setKitchenPrinter(config)
        }
      } else {
        if (!usbPrinter) {
          toast.error("Seleccioná una impresora USB")
          return
        }
        await setDefaultPrinter(usbPrinter)
      }
      toast.success("Impresora guardada correctamente")
      onSelected()
    } catch (e: any) {
      toast.error(tauriErrorMessage(e) || "No se pudo guardar la impresora")
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-5" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
        <div className="flex items-center gap-2 mb-4">
          <Printer className="h-5 w-5 text-primary" />
          <h2 className="text-base font-bold">{title}</h2>
        </div>

        {isKitchen && (
          <div className="flex gap-2 mb-4">
            <button
              type="button"
              onClick={() => setMode("usb")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                mode === "usb" ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground border-border hover:bg-muted"
              }`}
            >
              <Usb className="h-3.5 w-3.5" /> USB
            </button>
            <button
              type="button"
              onClick={() => setMode("tcp")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                mode === "tcp" ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground border-border hover:bg-muted"
              }`}
            >
              <Wifi className="h-3.5 w-3.5" /> Red
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> Buscando impresoras...
          </div>
        ) : mode === "tcp" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Configurá la impresora térmica de cocina conectada por cable Ethernet.
            </p>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Dirección IP</label>
              <input
                type="text"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleTest(); }}
                placeholder="192.168.1.100"
                className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Puerto</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleTest(); }}
                placeholder="9100"
                className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
              />
            </div>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !ip.trim() || !port}
              className="w-full py-2 rounded-lg border border-primary text-primary text-sm font-medium hover:bg-primary/5 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {testing && <Loader2 className="h-4 w-4 animate-spin" />}
              Probar conexión
            </button>
          </div>
        ) : printers.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No se encontraron impresoras instaladas. Verificá que la impresora térmica esté encendida y conectada por USB.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {isKitchen
                ? "Elegí la impresora que usará la cocina para imprimir comandas."
                : "Elegí la impresora térmica. Se usará para todas las facturas."}
            </p>
            <div className="max-h-60 overflow-auto border border-border rounded-lg divide-y divide-border">
              {printers.map((p) => (
                <label
                  key={p}
                  className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted transition-colors ${usbPrinter === p ? "bg-primary/10" : ""}`}
                >
                  <input
                    type="radio"
                    name="printer"
                    value={p}
                    checked={usbPrinter === p}
                    onChange={() => setUsbPrinter(p)}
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
            type="submit"
            disabled={saving || (mode === "tcp" ? !ip.trim() || !port : !usbPrinter)}
            className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar
          </button>
        </div>
        </form>
      </div>
    </div>
  )
}
