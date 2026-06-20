"use client"

import { useState, Suspense, useRef, useEffect, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Minus, Plus, Save, CreditCard, ChevronDown, ChevronUp, UtensilsCrossed, Loader2, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { formatCOP, IVA_RATE } from "@/lib/format"
import Image from "next/image"
import { useProducts } from "@/hooks/use-products"
import { useAuth } from "@/components/auth-provider"
import MixedPaymentModal from "@/components/mixed-payment-modal"
import { SplitBillPanel } from "@/components/split-bill-panel"
import { api } from "@/lib/api"
import { useThermalPrint } from "@/hooks/use-thermal-print"
import { printKitchenOrder } from "@/components/thermal-ticket"
import type { Table, Order } from "@/lib/types"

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

function ProductCard({ product, onAdd }: { product: ProductoDisplay; onAdd: () => void }) {
  return (
    <div className="group relative bg-card rounded-xl overflow-hidden border border-border hover:border-primary/50 hover:shadow-md transition-all duration-200">
      <div className="h-28 bg-muted relative">
        {product.image ? (
          <Image
            src={product.image}
            alt={product.name}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            crossOrigin="anonymous"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground/40">
            <UtensilsCrossed className="h-10 w-10" />
          </div>
        )}
        <span className="absolute top-2 left-2 bg-black/50 text-white text-[10px] font-medium px-2 py-0.5 rounded-full backdrop-blur-sm">
          {product.category}
        </span>
      </div>
      <div className="p-3">
        <h3 className="font-semibold text-sm leading-tight mb-2 line-clamp-1">{product.name}</h3>
        <div className="flex items-center justify-between gap-1">
          <span className="text-primary font-bold text-sm">{formatCOP(product.price)}</span>
          <button
            onClick={onAdd}
            aria-label={`Agregar ${product.name}`}
            className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/80 active:scale-95 transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

function OrderItemRow({ item, onUpdate, onNotesChange }: { item: ItemOrden; onUpdate: (delta: number) => void; onNotesChange?: (notes: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5 py-2.5 border-b border-border/50 last:border-0">
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-tight truncate">{item.product.name}</p>
        </div>
        <div className="flex items-center border border-border rounded-lg overflow-hidden shrink-0">
          <button onClick={() => onUpdate(-1)} aria-label="Reducir cantidad" className="p-1.5 hover:bg-destructive/10 hover:text-destructive transition-colors">
            <Minus className="h-3 w-3" />
          </button>
          <span className="px-2.5 text-sm font-semibold min-w-[1.5rem] text-center">{item.quantity}</span>
          <button onClick={() => onUpdate(1)} aria-label="Aumentar cantidad" className="p-1.5 hover:bg-primary/10 hover:text-primary transition-colors">
            <Plus className="h-3 w-3" />
          </button>
        </div>
        <span className="text-sm font-semibold w-20 text-right shrink-0 tabular-nums">
          {formatCOP(item.product.price * item.quantity)}
        </span>
      </div>
      {onNotesChange && (
        <input value={item.notes || ""} onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Nota del producto (ej: sin sal, bien cocido)"
          className="w-full h-7 px-2 text-xs rounded border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50" />
      )}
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
      <label className="block text-xs font-medium text-muted-foreground mb-1">
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      <input value={data[key]} onChange={(e) => onChange(key, e.target.value)} placeholder={placeholder}
        className="w-full h-8 px-2.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all" />
    </div>
  )

  return (
    <div className="mt-3 space-y-2.5 border border-border/60 rounded-xl p-3 bg-muted/20">
      {field("Nombre / Razón social", "clientName", "Nombre completo", true)}
      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-1">
          Tipo de documento<span className="text-destructive ml-0.5">*</span>
        </label>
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

function SalesContent() {
  const searchParams = useSearchParams()
  const tableNumber = searchParams.get("table") || ""
  const mergedParam = searchParams.get("merged") || ""
  const orderIdParam = searchParams.get("order") || ""
  const mergedTableNumbers = mergedParam ? mergedParam.split(",").map(Number).filter(n => !isNaN(n)) : []
  const { products: apiProducts, categories: apiCategories, loading: productsLoading } = useProducts()
  const { user } = useAuth()

  const [selectedCategory, setSelectedCategory] = useState("Todos")
  const [searchQuery, setSearchQuery] = useState("")
  const [orderItems, setOrderItems] = useState<ItemOrden[]>([])
  const [currentOrderId, setCurrentOrderId] = useState(orderIdParam || "")
  const [additionalNotes, setAdditionalNotes] = useState("")
  const [showInvoiceFields, setShowInvoiceFields] = useState(false)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitOrderId, setSplitOrderId] = useState("")
  const [splitItems, setSplitItems] = useState<{ id: string; name: string; quantity: number; unit_price: number }[]>([])
  const [tableMap, setTableMap] = useState<Record<number, string>>({})
  const [invoiceData, setInvoiceData] = useState<InvoiceData>({
    clientName: "", docType: "CC", docNumber: "", clientEmail: "", clientPhone: "", clientAddress: "",
  })

  const orderEndRef = useRef<HTMLDivElement>(null)

  // Load existing order if order_id is provided in URL (e.g. after merging tables)
  useEffect(() => {
    if (orderIdParam) {
      setCurrentOrderId(orderIdParam)
    }
  }, [orderIdParam])

  useEffect(() => {
    api.getTables().then((res) => {
      const map: Record<number, string> = {}
      for (const t of res.data) {
        map[t.table_number] = t.id
      }
      setTableMap(map)
    }).catch(() => {})
  }, [])

  const products = useMemo(() =>
    apiProducts.map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      category: p.categories?.name || "General",
      image: p.image_url || "",
    })),
    [apiProducts]
  )

  const categories = useMemo(() => {
    const names = apiCategories.map((c) => c.name)
    return ["Todos", ...names]
  }, [apiCategories])

  const filteredProducts = products.filter((p) => {
    const matchesCat = selectedCategory === "Todos" || p.category === selectedCategory
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesCat && matchesSearch
  })

  const addToOrder = (product: ProductoDisplay) => {
    setOrderItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id)
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        )
      }
      return [...prev, { product, quantity: 1 }]
    })
    setTimeout(() => orderEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
  }

  const updateQuantity = (productId: string, delta: number) => {
    setOrderItems((prev) =>
      prev.map((i) => i.product.id === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i)
        .filter((i) => i.quantity > 0)
    )
  }

  const handleInvoiceField = (field: keyof InvoiceData, value: string) => {
    setInvoiceData((prev) => ({ ...prev, [field]: value }))
  }

  const handleSplitBill = async () => {
    if (orderItems.length === 0 || !user) return
    setProcessing(true)
    try {
      const tableId = tableNumber ? tableMap[Number(tableNumber)] : undefined
      const mergedIds = mergedTableNumbers.map(n => tableMap[n]).filter(Boolean) as string[]

      let order: Order
      if (currentOrderId) {
        order = await api.addItemsToOrder(currentOrderId, orderItems.map((i) => ({
          product_id: i.product.id,
          quantity: i.quantity,
          unit_price: i.product.price,
          notes: i.notes,
        })))
      } else {
        order = await api.createOrder({
          table_id: mergedIds.length > 0 ? mergedIds[0] : (tableId || undefined),
          table_ids: mergedIds.length > 0 ? mergedIds : undefined,
          notes: additionalNotes || undefined,
          items: orderItems.map((i) => ({
            product_id: i.product.id,
            quantity: i.quantity,
            unit_price: i.product.price,
            notes: i.notes,
          })),
        })
      }
      setSplitOrderId(order.id)
      const items = (order.order_items || []).map((oi: any) => ({
        id: oi.id,
        name: oi.products?.name || "Producto",
        quantity: oi.quantity,
        unit_price: Number(oi.unit_price),
      }))
      setSplitItems(items)
      setSplitOpen(true)
    } catch (e: any) {
      toast.error(e.message || "Error al crear pedido")
    } finally {
      setProcessing(false)
    }
  }

  const [savingDraft, setSavingDraft] = useState(false)
  const { printInvoice } = useThermalPrint()

  const handleSaveDraft = async () => {
    if (orderItems.length === 0 || !user) return
    setSavingDraft(true)
    try {
      const tableId = tableNumber ? tableMap[Number(tableNumber)] : undefined
      const mergedIds = mergedTableNumbers.map(n => tableMap[n]).filter(Boolean) as string[]
      await api.createOrder({
        table_id: mergedIds.length > 0 ? mergedIds[0] : (tableId || undefined),
        table_ids: mergedIds.length > 0 ? mergedIds : undefined,
        notes: additionalNotes || undefined,
        items: orderItems.map((i) => ({ product_id: i.product.id, quantity: i.quantity, unit_price: i.product.price, notes: i.notes })),
      })
      printKitchenOrder({
        tableNumber: tableNumber || undefined,
        items: orderItems.map((i) => ({ name: i.product.name, quantity: i.quantity, notes: i.notes })),
        notes: additionalNotes || undefined,
      })
      setOrderItems([])
      setAdditionalNotes("")
    } catch (e: any) { toast.error(e.message || "Error") }
    finally { setSavingDraft(false) }
  }

  const handleSplitSuccess = () => {
    setOrderItems([])
    setAdditionalNotes("")
    setSplitOpen(false)
    setSplitOrderId("")
    setSplitItems([])
  }

  const handleConfirmPayment = async (splits: { type: string; amount: number; reference?: string }[]) => {
    if (orderItems.length === 0 || !user || splits.length === 0) return
    setProcessing(true)
    try {
      const tableId = tableNumber ? tableMap[Number(tableNumber)] : undefined
      const mergedIds = mergedTableNumbers.map(n => tableMap[n]).filter(Boolean) as string[]

      // Use existing order (e.g. from merge) or create a new one
      let order: Order
      if (currentOrderId) {
        order = await api.addItemsToOrder(currentOrderId, orderItems.map((i) => ({
          product_id: i.product.id,
          quantity: i.quantity,
          unit_price: i.product.price,
          notes: i.notes,
        })))
      } else {
        const orderPayload = {
          table_id: mergedIds.length > 0 ? mergedIds[0] : (tableId || undefined),
          table_ids: mergedIds.length > 0 ? mergedIds : undefined,
          notes: additionalNotes || undefined,
          items: orderItems.map((i) => ({
            product_id: i.product.id,
            quantity: i.quantity,
            unit_price: i.product.price,
            notes: i.notes,
          })),
        }
        order = await api.createOrder(orderPayload)
      }

      printKitchenOrder({
        tableNumber: tableNumber || undefined,
        items: orderItems.map((i) => ({ name: i.product.name, quantity: i.quantity, notes: i.notes })),
        notes: additionalNotes || undefined,
      })

      const hasCustomerData = showInvoiceFields && invoiceData.clientName
      const paymentResult = await api.createMixedPayment({
        order_id: order.id, splits,
        customer_name: hasCustomerData ? invoiceData.clientName : undefined,
        customer_document_type: hasCustomerData ? invoiceData.docType : undefined,
        customer_document_number: hasCustomerData ? invoiceData.docNumber : undefined,
        customer_email: invoiceData.clientEmail || undefined,
        customer_phone: invoiceData.clientPhone || undefined,
        customer_address: invoiceData.clientAddress || undefined,
      })

      let invoiceId = ""
      const invoice = await api.getInvoiceByOrderId(order.id)
      if (invoice) invoiceId = invoice.id

      setOrderItems([])
      setAdditionalNotes("")
      setPaymentModalOpen(false)
      const change = (paymentResult as any)?.change || 0
      if (invoiceId) {
        await printInvoice(invoiceId, change)
        toast.success("Factura enviada a impresión")
      }
    } catch (e: any) {
      toast.error(e.message || "Error")
    } finally {
      setProcessing(false)
    }
  }

  const subtotal = orderItems.reduce((sum, i) => sum + i.product.price * i.quantity, 0)
  const iva = subtotal * IVA_RATE
  const total = subtotal + iva

  if (productsLoading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando productos...
      </div>
    )
  }

  return (
    <>
      <div className="flex h-[calc(100vh-4rem)]">
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-border space-y-3 shrink-0">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input placeholder="Buscar plato, bebida..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-background transition-all" />
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {categories.map((cat) => (
                <button key={cat} onClick={() => setSelectedCategory(cat)}
                  className={cn("px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all",
                    selectedCategory === cat ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground")}>
                  {cat}
                </button>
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
            {tableNumber && (
              <span className="bg-primary/10 text-primary border border-primary/20 text-xs font-bold px-2.5 py-1 rounded-lg">
                Mesa {tableNumber}
                {mergedTableNumbers.length > 1 && <span className="ml-1 opacity-60">+{mergedTableNumbers.slice(1).join(', ')}</span>}
              </span>
            )}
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
                  <OrderItemRow key={item.product.id} item={item} onUpdate={(delta) => updateQuantity(item.product.id, delta)}
                    onNotesChange={(notes) => setOrderItems((prev) => prev.map((i) => i.product.id === item.product.id ? { ...i, notes } : i))} />
                ))}
                <div ref={orderEndRef} />
              </>
            )}
          </div>

          <div className="border-t border-border p-4 space-y-3 shrink-0">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatCOP(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>IVA ({Math.round(IVA_RATE * 100)}%)</span>
                <span className="tabular-nums">{formatCOP(iva)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-1 border-t border-border">
                <span>Total</span>
                <span className="tabular-nums text-primary">{formatCOP(total)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Notas adicionales</label>
              <textarea value={additionalNotes} onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Instrucciones especiales..." rows={2}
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
              <button disabled={orderItems.length === 0 || savingDraft} onClick={handleSaveDraft}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                {savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
              </button>
              <button disabled={orderItems.length === 0 || processing} onClick={() => setPaymentModalOpen(true)}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <CreditCard className="h-4 w-4" /> Pagar
              </button>
            </div>
            <button disabled={orderItems.length === 0 || processing} onClick={handleSplitBill}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-dashed border-border text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              <Users className="h-4 w-4" /> Dividir cuenta
            </button>
          </div>
        </div>
      </div>

      <MixedPaymentModal open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} total={total} onConfirm={handleConfirmPayment} processing={processing} />
      <SplitBillPanel
        open={splitOpen}
        onClose={() => { setSplitOpen(false); setSplitOrderId(""); setSplitItems([]) }}
        orderId={splitOrderId}
        items={splitItems}
        onSuccess={handleSplitSuccess}
      />
    </>
  )
}

export default function SalesPage() {
  return (
    <Suspense fallback={
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm">Cargando...</div>
    }>
      <SalesContent />
    </Suspense>
  )
}
