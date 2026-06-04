"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Minus, Plus, Save, CreditCard, ChevronDown, ChevronUp, UtensilsCrossed, Loader2, DollarSign, LogOut } from "lucide-react"
import { cn } from "@/lib/utils"
import Image from "next/image"
import { useProducts } from "@/hooks/use-products"
import { useAuth } from "@/components/auth-provider"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"

interface ProductoDisplay {
  id: string
  name: string
  price: number
  category: string
  image?: string
}

interface ItemOrden {
  product: ProductoDisplay
  quantity: number
  notes?: string
}

type MetodoPago = "Efectivo" | "Tarjeta débito" | "Tarjeta crédito" | "Transferencia" | "QR" | "Pago mixto"

const IVA_RATE = 0.08
const CURRENCY = "COP"

const formatCOP = (value: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 }).format(value)

function ProductCard({ product, onAdd }: { product: ProductoDisplay; onAdd: () => void }) {
  return (
    <div className="group relative bg-card rounded-xl overflow-hidden border border-border hover:border-primary/50 hover:shadow-md transition-all duration-200">
      <div className="h-28 bg-muted relative">
        {product.image ? (
          <Image src={product.image} alt={product.name} fill className="object-cover group-hover:scale-105 transition-transform duration-300" crossOrigin="anonymous" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground/40"><UtensilsCrossed className="h-10 w-10" /></div>
        )}
        <span className="absolute top-2 left-2 bg-black/50 text-white text-[10px] font-medium px-2 py-0.5 rounded-full backdrop-blur-sm">{product.category}</span>
      </div>
      <div className="p-3">
        <h3 className="font-semibold text-sm leading-tight mb-2 line-clamp-1">{product.name}</h3>
        <div className="flex items-center justify-between gap-1">
          <span className="text-primary font-bold text-sm">{formatCOP(product.price)}</span>
          <button onClick={onAdd} aria-label={`Agregar ${product.name}`}
            className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/80 active:scale-95 transition-all">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

function OrderItemRow({ item, onUpdate }: { item: ItemOrden; onUpdate: (delta: number) => void }) {
  return (
    <div className="flex items-center gap-2 py-2.5 border-b border-border/50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-tight truncate">{item.product.name}</p>
        {item.notes && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{item.notes}</p>}
      </div>
      <div className="flex items-center border border-border rounded-lg overflow-hidden shrink-0">
        <button onClick={() => onUpdate(-1)} aria-label="Reducir cantidad" className="p-1.5 hover:bg-destructive/10 hover:text-destructive transition-colors"><Minus className="h-3 w-3" /></button>
        <span className="px-2.5 text-sm font-semibold min-w-[1.5rem] text-center">{item.quantity}</span>
        <button onClick={() => onUpdate(1)} aria-label="Aumentar cantidad" className="p-1.5 hover:bg-primary/10 hover:text-primary transition-colors"><Plus className="h-3 w-3" /></button>
      </div>
      <span className="text-sm font-semibold w-20 text-right shrink-0 tabular-nums">{formatCOP(item.product.price * item.quantity)}</span>
    </div>
  )
}

function PaymentModal({ open, onClose, total, onConfirm, processing }: {
  open: boolean; onClose: () => void; total: number; onConfirm: (method: MetodoPago) => void; processing: boolean
}) {
  const [method, setMethod] = useState<MetodoPago>("Efectivo")
  if (!open) return null
  const metodos: MetodoPago[] = ["Efectivo", "Tarjeta débito", "Tarjeta crédito", "Transferencia", "QR", "Pago mixto"]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-border">
          <h2 className="text-base font-bold">Método de pago</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Total a cobrar: <span className="font-semibold text-foreground">{formatCOP(total)}</span></p>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-2 gap-2">
            {metodos.map((m) => (
              <button key={m} onClick={() => setMethod(m)}
                className={cn("px-3 py-2.5 rounded-lg text-sm font-medium border transition-all text-left",
                  method === m ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 border-border hover:border-primary/50 hover:bg-muted")}>{m}</button>
            ))}
          </div>
        </div>
        <div className="px-5 pb-5 flex gap-2">
          <button onClick={onClose} disabled={processing}
            className="flex-1 py-2.5 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">Cancelar</button>
          <button onClick={() => onConfirm(method)} disabled={processing}
            className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {processing && <Loader2 className="h-4 w-4 animate-spin" />}
            {processing ? "Procesando..." : "Confirmar pago"}
          </button>
        </div>
      </div>
    </div>
  )
}

interface InvoiceData {
  clientName: string; docType: string; docNumber: string; clientEmail: string; clientPhone: string; clientAddress: string
}
const DOC_TYPES = ["CC", "NIT", "CE", "Pasaporte", "Otro"]

function InvoiceFields({ open, data, onChange }: {
  open: boolean; data: InvoiceData; onChange: (field: keyof InvoiceData, value: string) => void
}) {
  if (!open) return null
  const field = (label: string, key: keyof InvoiceData, placeholder: string, required = false) => (
    <div>
      <label className="block text-xs font-medium text-muted-foreground mb-1">{label}{required && <span className="text-destructive ml-0.5">*</span>}</label>
      <input value={data[key]} onChange={(e) => onChange(key, e.target.value)} placeholder={placeholder}
        className="w-full h-8 px-2.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all" />
    </div>
  )
  return (
    <div className="mt-3 space-y-2.5 border border-border/60 rounded-xl p-3 bg-muted/20">
      {field("Nombre / Razón social", "clientName", "Nombre completo", true)}
      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-1">Tipo de documento<span className="text-destructive ml-0.5">*</span></label>
        <select value={data.docType} onChange={(e) => onChange("docType", e.target.value)}
          className="w-full h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50">
          {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      {field("Número de documento", "docNumber", "Ej: 1234567890", true)}
      {field("Correo electrónico", "clientEmail", "email@cliente.com", true)}
      {field("Teléfono", "clientPhone", "Opcional")}
      {field("Dirección", "clientAddress", "Opcional")}
    </div>
  )
}

import { Suspense } from "react"

function CajeroContent() {
  const searchParams = useSearchParams()
  const tableNumber = searchParams.get("table") || ""
  const { products: apiProducts, categories: apiCategories, loading: productsLoading } = useProducts()
  const { user } = useAuth()

  const [registerOpen, setRegisterOpen] = useState<boolean | null>(null)
  const [registerId, setRegisterId] = useState<string | null>(null)
  const [showOpenRegister, setShowOpenRegister] = useState(false)
  const [initialAmount, setInitialAmount] = useState("100000")
  const [openingRegister, setOpeningRegister] = useState(false)

  const [selectedCategory, setSelectedCategory] = useState("Todos")
  const [searchQuery, setSearchQuery] = useState("")
  const [orderItems, setOrderItems] = useState<ItemOrden[]>([])
  const [additionalNotes, setAdditionalNotes] = useState("")
  const [showInvoiceFields, setShowInvoiceFields] = useState(false)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [tableMap, setTableMap] = useState<Record<number, string>>({})
  const [invoiceData, setInvoiceData] = useState<InvoiceData>({
    clientName: "", docType: "CC", docNumber: "", clientEmail: "", clientPhone: "", clientAddress: "",
  })
  const orderEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.getCurrentRegister().then((reg) => {
      if (reg) { setRegisterOpen(true); setRegisterId(reg.id) }
      else { setRegisterOpen(false); setShowOpenRegister(true) }
    }).catch(() => setRegisterOpen(false))
    api.getTables().then((res) => {
      const map: Record<number, string> = {}
      for (const t of res.data) map[t.table_number] = t.id
      setTableMap(map)
    }).catch(() => {})
  }, [])

  const products = useMemo(() =>
    apiProducts.map((p) => ({ id: p.id, name: p.name, price: Number(p.price), category: p.categories?.name || "General", image: p.image_url || "" })),
    [apiProducts]
  )
  const categories = useMemo(() => ["Todos", ...apiCategories.map((c) => c.name)], [apiCategories])

  const filteredProducts = products.filter((p) => {
    const matchesCat = selectedCategory === "Todos" || p.category === selectedCategory
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesCat && matchesSearch
  })

  const addToOrder = (product: ProductoDisplay) => {
    setOrderItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id)
      if (existing) return prev.map((i) => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i)
      return [...prev, { product, quantity: 1 }]
    })
    setTimeout(() => orderEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
  }

  const updateQuantity = (productId: string, delta: number) => {
    setOrderItems((prev) =>
      prev.map((i) => i.product.id === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter((i) => i.quantity > 0)
    )
  }

  const handleInvoiceField = (field: keyof InvoiceData, value: string) => setInvoiceData((prev) => ({ ...prev, [field]: value }))

  const handleOpenRegister = async () => {
    setOpeningRegister(true)
    try {
      const reg = await api.openRegister({ initial_amount: Number(initialAmount) })
      setRegisterId(reg.id)
      setRegisterOpen(true)
      setShowOpenRegister(false)
    } catch (e: any) { alert(e.message) }
    finally { setOpeningRegister(false) }
  }

  const handleCloseRegister = async () => {
    if (!registerId) return
    const counted = prompt("Ingrese el conteo final de caja:")
    if (!counted) return
    try {
      await api.closeRegister(registerId, { counted_cash: Number(counted) })
      setRegisterOpen(false)
      setRegisterId(null)
      setShowOpenRegister(true)
    } catch (e: any) { alert(e.message) }
  }

  const handleConfirmPayment = async (method: MetodoPago) => {
    if (orderItems.length === 0 || !user) return
    setProcessing(true)
    try {
      const tableId = tableNumber ? tableMap[Number(tableNumber)] : undefined
      const order = await api.createOrder({
        table_id: tableId || null,
        notes: additionalNotes || undefined,
        items: orderItems.map((i) => ({ product_id: i.product.id, quantity: i.quantity, unit_price: i.product.price, notes: i.notes })),
      })
      const paymentTypeMap: Record<string, string> = {
        "Efectivo": "efectivo", "Tarjeta débito": "tarjeta_debito", "Tarjeta crédito": "tarjeta_credito",
        "Transferencia": "transferencia", "QR": "qr", "Pago mixto": "efectivo",
      }
      await api.createPayment({ order_id: order.id, type: paymentTypeMap[method] || "efectivo", amount: order.total })
      if (showInvoiceFields && invoiceData.clientName) {
        await api.createInvoice({
          order_id: order.id, customer_name: invoiceData.clientName,
          customer_document_type: invoiceData.docType, customer_document_number: invoiceData.docNumber,
          customer_email: invoiceData.clientEmail || undefined, customer_phone: invoiceData.clientPhone || undefined,
          customer_address: invoiceData.clientAddress || undefined,
        })
      }
      setOrderItems([])
      setAdditionalNotes("")
      setPaymentModalOpen(false)
    } catch (e: any) { alert(e.message) }
    finally { setProcessing(false) }
  }

  const subtotal = orderItems.reduce((sum, i) => sum + i.product.price * i.quantity, 0)
  const iva = subtotal * IVA_RATE
  const total = subtotal + iva

  if (registerOpen === null || productsLoading) {
    return <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2"><Loader2 className="h-4 w-4 animate-spin" />Cargando...</div>
  }

  if (showOpenRegister) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <div className="bg-card border border-border rounded-2xl p-8 max-w-sm w-full shadow-lg space-y-6">
          <div className="text-center">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary mb-4">
              <DollarSign className="h-7 w-7 text-primary-foreground" />
            </div>
            <h2 className="text-xl font-bold">Apertura de Caja</h2>
            <p className="text-sm text-muted-foreground mt-1">Ingresa el monto inicial para abrir la caja registradora</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Monto inicial ({CURRENCY})</label>
            <input type="number" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)}
              className="w-full h-11 px-3 text-lg font-bold text-center rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50" />
          </div>
          <Button className="w-full h-11 text-base" onClick={handleOpenRegister} disabled={openingRegister}>
            {openingRegister ? <Loader2 className="h-5 w-5 animate-spin" /> : "Abrir Caja"}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="flex h-[calc(100vh-4rem)]">
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-border space-y-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input placeholder="Buscar plato, bebida..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-background transition-all" />
              </div>
              <Button variant="outline" size="sm" onClick={handleCloseRegister} className="shrink-0 text-destructive border-destructive/30 hover:bg-destructive/10">
                <LogOut className="h-3.5 w-3.5 mr-1" /> Cerrar caja
              </Button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {categories.map((cat) => (
                <button key={cat} onClick={() => setSelectedCategory(cat)}
                  className={cn("px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all",
                    selectedCategory === cat ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground")}>{cat}</button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-auto p-4">
            {filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                <UtensilsCrossed className="h-10 w-10 opacity-30" />
                <p className="text-sm">No se encontraron productos para "{searchQuery}"</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} onAdd={() => addToOrder(product)} />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="w-80 border-l border-border bg-card flex flex-col shrink-0">
          <div className="px-4 py-3.5 border-b border-border flex items-center justify-between shrink-0">
            <h2 className="font-bold text-base">Orden actual</h2>
            {tableNumber && <span className="bg-primary/10 text-primary border border-primary/20 text-xs font-bold px-2.5 py-1 rounded-lg">Mesa {tableNumber}</span>}
          </div>
          <div className="flex-1 overflow-auto px-4 py-2">
            {orderItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2 py-10">
                <UtensilsCrossed className="h-8 w-8 opacity-25" />
                <p className="text-xs">Agrega productos a la orden</p>
              </div>
            ) : (
              <>
                {orderItems.map((item) => (
                  <OrderItemRow key={item.product.id} item={item} onUpdate={(delta) => updateQuantity(item.product.id, delta)} />
                ))}
                <div ref={orderEndRef} />
              </>
            )}
          </div>
          <div className="border-t border-border p-4 space-y-3 shrink-0">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span className="tabular-nums">{formatCOP(subtotal)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>IVA (8%)</span><span className="tabular-nums">{formatCOP(iva)}</span></div>
              <div className="flex justify-between font-bold text-base pt-1 border-t border-border"><span>Total</span><span className="tabular-nums text-primary">{formatCOP(total)}</span></div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Notas adicionales</label>
              <textarea value={additionalNotes} onChange={(e) => setAdditionalNotes(e.target.value)} placeholder="Instrucciones especiales..." rows={2}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-border bg-background resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all" />
            </div>
            <div>
              <button onClick={() => setShowInvoiceFields((v) => !v)}
                className={cn("w-full flex items-center justify-between px-3 py-2 rounded-lg border text-sm font-medium transition-all",
                  showInvoiceFields ? "bg-primary/10 border-primary/30 text-primary" : "border-border hover:bg-muted/50 text-foreground")}>
                <span>Factura electrónica</span>
                {showInvoiceFields ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              <InvoiceFields open={showInvoiceFields} data={invoiceData} onChange={handleInvoiceField} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button disabled={orderItems.length === 0}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                <Save className="h-4 w-4" /> Guardar
              </button>
              <button disabled={orderItems.length === 0} onClick={() => setPaymentModalOpen(true)}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <CreditCard className="h-4 w-4" /> Pagar
              </button>
            </div>
          </div>
        </div>
      </div>
      <PaymentModal open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} total={total} onConfirm={handleConfirmPayment} processing={processing} />
    </>
  )
}

export default function CajeroPage() {
  return (
    <Suspense fallback={
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm">Cargando...</div>
    }>
      <CajeroContent />
    </Suspense>
  )
}
