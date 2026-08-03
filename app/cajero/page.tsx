"use client"

import { useState, useEffect, useMemo, useRef, useCallback, memo } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Search, Minus, Plus, Save, CreditCard, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, UtensilsCrossed, Loader2, DollarSign, LogOut, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, X, WifiOff, Printer, Ticket } from "lucide-react"
import { toast } from "sonner"
import { cn, resolveImageUrl } from "@/lib/utils"
import { formatCOP, CURRENCY } from "@/lib/format"
import { generateInvoiceSummary } from "@/lib/calculations"
import Image from "next/image"
import { useProducts } from "@/hooks/use-products"
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut"
import { useAuth } from "@/components/auth-provider"
import { useOnlineStatus } from "@/hooks/use-online-status"
import MixedPaymentModal from "@/components/mixed-payment-modal"
import { apiOffline as api } from "@/lib/api-offline"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Suspense } from "react"
import { createRealtime } from "@/lib/realtime"
import { getNetworkState } from "@/lib/network"
import { useStaleRegisterAlert } from "@/hooks/use-stale-register-alert"
import { isTauri, printKitchenOrderNative, getKitchenPrinter, setKitchenPrinter, checkKitchenPrinterStatus, syncKitchenPrinter, tauriErrorMessage, type KitchenPrintPayload, type PrinterConfig } from "@/lib/tauri-print"
import type { TiqueteraUser, RestaurantConfig, CashRegister } from "@/lib/types"

interface ProductoDisplay {
  id: string
  name: string
  price: number
  category: string
  image?: string
  description?: string
}

interface ItemOrden {
  product: ProductoDisplay
  quantity: number
  notes?: string
  // Multiple principle/soup per unit (each unit can have different selection)
  unitSelections?: { principio?: string; sopa?: string }[]
  // Legacy single selection (kept for backward compatibility)
  principio?: string
  sopa?: string
}

const isBeverageCategory = (category: string) => /bebida|jugo|gaseosa|licor/i.test(category)

const ProductCard = memo(function ProductCard({ product, onAdd, onImageClick, hidePrice }: { product: ProductoDisplay; onAdd: () => void; onImageClick?: () => void; hidePrice?: boolean }) {
  return (
    <div className="group relative bg-card rounded-xl overflow-hidden border border-border hover:border-primary/50 hover:shadow-md transition-all duration-200">
      <div className="aspect-[4/3] bg-muted relative cursor-pointer" onClick={onImageClick}>
        {product.image ? (
          <Image src={product.image} alt={product.name} fill className="object-cover group-hover:scale-105 transition-transform duration-300" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground/40"><UtensilsCrossed className="h-10 w-10" /></div>
        )}
        <span className="absolute top-2 left-2 bg-black/50 text-white text-[10px] font-medium px-2 py-0.5 rounded-full backdrop-blur-sm">{product.category}</span>
      </div>
      <div className="p-3">
        <h3 className="font-semibold text-sm leading-tight mb-2 line-clamp-1">{product.name}</h3>
        <div className="flex items-center justify-between gap-1">
          {hidePrice ? (
            <span className="text-amber-600 font-semibold text-xs">Tiquetera</span>
          ) : (
            <span className="text-primary font-bold text-sm">{formatCOP(product.price)}</span>
          )}
          <button onClick={onAdd} aria-label={`Agregar ${product.name}`}
            className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/80 active:scale-95 transition-all">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
})

function OrderItemRow({
  item,
  onUpdate,
  onNotesChange,
  onUnitSelectionChange,
  principioOpts,
  sopaOpts,
  hidePrice,
}: {
  item: ItemOrden
  onUpdate: (delta: number) => void
  onNotesChange?: (notes: string) => void
  onUnitSelectionChange?: (unitIndex: number, field: 'principio' | 'sopa', value: string) => void
  principioOpts: string[]
  sopaOpts: string[]
  hidePrice?: boolean
}) {
  const showSelections = !isBeverageCategory(item.product.category) && onUnitSelectionChange
  const unitSelections = item.unitSelections || []
  // Ensure unitSelections has enough entries
  const selections = Array.from({ length: item.quantity }, (_, i) => unitSelections[i] || {})

  return (
    <div className="flex flex-col gap-1.5 py-2.5 border-b border-border/50 last:border-0">
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-tight truncate">{item.product.name}</p>
        </div>
        <div className="flex items-center border border-border rounded-lg overflow-hidden shrink-0">
          <button onClick={() => onUpdate(-1)} aria-label="Reducir cantidad" className="p-1.5 hover:bg-destructive/10 hover:text-destructive transition-colors"><Minus className="h-3 w-3" /></button>
          <span className="px-2.5 text-sm font-semibold min-w-[1.5rem] text-center">{item.quantity}</span>
          <button onClick={() => onUpdate(1)} aria-label="Aumentar cantidad" className="p-1.5 hover:bg-primary/10 hover:text-primary transition-colors"><Plus className="h-3 w-3" /></button>
        </div>
        {hidePrice ? (
          <span className="text-xs font-semibold w-20 text-right shrink-0 text-amber-600">Tiquetera</span>
        ) : (
          <span className="text-sm font-semibold w-20 text-right shrink-0 tabular-nums">{formatCOP(item.product.price * item.quantity)}</span>
        )}
      </div>
      {showSelections && item.quantity > 0 && (
        <div className="flex flex-col gap-1 mt-1">
          {selections.map((sel, idx) => (
            <div key={idx} className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground w-4 shrink-0">{idx + 1}.</span>
              <select
                value={sel.principio || ""}
                onChange={(e) => onUnitSelectionChange(idx, 'principio', e.target.value)}
                className="h-6 flex-1 min-w-0 px-1.5 text-[10px] rounded border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50"
              >
                <option value="">Principio...</option>
                {principioOpts.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
              <select
                value={sel.sopa || ""}
                onChange={(e) => onUnitSelectionChange(idx, 'sopa', e.target.value)}
                className="h-6 flex-1 min-w-0 px-1.5 text-[10px] rounded border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50"
              >
                <option value="">Sopa...</option>
                {sopaOpts.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      {onNotesChange && (
        <input value={item.notes || ""} onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Nota del producto (ej: sin sal, bien cocido)"
          className="w-full h-7 px-2 text-xs rounded border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50" />
      )}
    </div>
  )
}

function CategorySlider({ categories, selected, onSelect }: { categories: string[]; selected: string; onSelect: (cat: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const dragStart = useRef({ x: 0, scroll: 0, active: false })

  const checkArrows = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 1)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }, [])

  useEffect(() => {
    checkArrows()
    const el = containerRef.current
    if (!el) return
    el.addEventListener('scroll', checkArrows, { passive: true })
    window.addEventListener('resize', checkArrows)
    return () => {
      el.removeEventListener('scroll', checkArrows)
      window.removeEventListener('resize', checkArrows)
    }
  }, [checkArrows])

  useEffect(() => {
    const el = itemRefs.current[selected]
    const container = containerRef.current
    if (!el || !container) return
    const target = el.offsetLeft - container.clientWidth / 2 + el.clientWidth / 2
    container.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
  }, [selected, categories])

  const scrollBy = (dir: number) => {
    const el = containerRef.current
    if (!el) return
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: 'smooth' })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const el = containerRef.current
    if (!el) return
    dragStart.current = { x: e.clientX, scroll: el.scrollLeft, active: true }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current.active) return
    const el = containerRef.current
    if (!el) return
    const delta = Math.abs(e.clientX - dragStart.current.x)
    if (delta > 5 && !isDragging) setIsDragging(true)
    if (isDragging || delta > 5) {
      el.scrollLeft = dragStart.current.scroll + (dragStart.current.x - e.clientX)
    }
  }

  const onPointerUp = () => {
    dragStart.current.active = false
    setIsDragging(false)
  }

  return (
    <div className="relative group">
      {canLeft && (
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-10 h-7 w-7 flex items-center justify-center rounded-full bg-background/90 border shadow-sm text-foreground hover:bg-muted"
          aria-label="Desplazar izquierda"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        className={cn(
          "flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none select-none scroll-smooth snap-x snap-mandatory",
          isDragging ? "cursor-grabbing" : "cursor-grab"
        )}
        style={{ touchAction: 'pan-y' }}
      >
        {categories.map((cat, index) => {
          const shortcutNumber = index + 1
          const BADGES = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮']
          const badge = shortcutNumber >= 1 && shortcutNumber <= 15 ? BADGES[shortcutNumber - 1] : null
          const shortcutLabel = shortcutNumber <= 9 ? `Ctrl+${shortcutNumber}` : `Ctrl+Shift+${shortcutNumber - 9}`
          return (
            <button
              key={cat}
              ref={(el) => { itemRefs.current[cat] = el }}
              type="button"
              onClick={() => onSelect(cat)}
              className={cn(
                "inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all snap-start shrink-0",
                selected === cat ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
              )}
              title={`${cat} (${shortcutLabel})`}
            >
              {badge && <span className="text-[10px] opacity-80 leading-none">{badge}</span>}
              <span>{cat}</span>
            </button>
          )
        })}
      </div>
      {canRight && (
        <button
          type="button"
          onClick={() => scrollBy(1)}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 h-7 w-7 flex items-center justify-center rounded-full bg-background/90 border shadow-sm text-foreground hover:bg-muted"
          aria-label="Desplazar derecha"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}



interface InvoiceData {
  clientName: string; docType: string; docNumber: string; clientEmail: string; clientPhone: string; clientAddress: string
}
const DOC_TYPES = ["CC", "NIT", "CE", "Pasaporte", "Otro"]

function CajeroContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tableNumber = searchParams.get("table") || ""
  const { products: apiProducts, categories: apiCategories, loading: productsLoading, refetch: refetchProducts } = useProducts()
  const { user } = useAuth()
  const { mode: connectionMode, pendingCount } = useOnlineStatus()
  const isOffline = connectionMode === 'offline'

  const [registerOpen, setRegisterOpen] = useState<boolean | null>(null)
  const [registerId, setRegisterId] = useState<string | null>(null)
  const [registerData, setRegisterData] = useState<CashRegister | null>(null)
  const [showOpenRegister, setShowOpenRegister] = useState(false)
  const [initialAmount, setInitialAmount] = useState("")
  const [openingRegister, setOpeningRegister] = useState(false)
  const [staleRegisterWarning, setStaleRegisterWarning] = useState(false)
  const [closingStale, setClosingStale] = useState(false)
  const [showMovementForm, setShowMovementForm] = useState<"ingreso" | "egreso" | null>(null)
  const [movementAmount, setMovementAmount] = useState("")
  const [movementDesc, setMovementDesc] = useState("")
  const [processingMovement, setProcessingMovement] = useState(false)
  const [liveExpect, setLiveExpect] = useState<number | null>(null)

  const [selectedCategory, setSelectedCategory] = useState("Todos")
  const [searchQuery, setSearchQuery] = useState("")
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false)
  const [searchHighlighted, setSearchHighlighted] = useState(0)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const [productPage, setProductPage] = useState(1)
  const PRODUCTS_PAGE_SIZE = 60
  const [orderItems, setOrderItems] = useState<ItemOrden[]>([])
  const [additionalNotes, setAdditionalNotes] = useState("")
  const [discount, setDiscount] = useState("")
  const [deliveryFee, setDeliveryFee] = useState("")
  const [containerFee, setContainerFee] = useState("")
  const [tiqueteraUsers, setTiqueteraUsers] = useState<TiqueteraUser[]>([])
  const [selectedTiqueteraId, setSelectedTiqueteraId] = useState<string>("")
  const [lastKitchenTicket, setLastKitchenTicket] = useState<null | KitchenPrintPayload>(null)
  const categoryShortcutsRef = useRef<Record<string, string>>({})
  const orderItemsCountRef = useRef(0)

  useEffect(() => {
    setProductPage(1)
  }, [searchQuery, selectedCategory])

  const [manualTableNumber, setManualTableNumber] = useState("")
  const [showInvoiceFields, setShowInvoiceFields] = useState(false)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [pendingChange, setPendingChange] = useState<number | null>(null)
  const [tableMap, setTableMap] = useState<Record<number, string>>({})
  const [invoiceData, setInvoiceData] = useState<InvoiceData>({
    clientName: "", docType: "NIT", docNumber: "222222222", clientEmail: "", clientPhone: "", clientAddress: "",
  })
  const [config, setConfig] = useState<RestaurantConfig | null>(null)
  const orderEndRef = useRef<HTMLDivElement>(null)
  const realtimeRef = useRef<any>(null)
  const [detailProduct, setDetailProduct] = useState<ProductoDisplay | null>(null)

  useStaleRegisterAlert(registerData)

  const refreshConfig = useCallback(() => {
    api.getConfig().then((cfg) => {
      setConfig(cfg)
    }).catch((e) => { console.error('[Cajero] getConfig failed:', e) })
  }, [])

  const updateRegisterState = (reg: any) => {
    setRegisterId(reg.id)
    setRegisterData(reg as CashRegister)
    const init = Number(reg.initial_amount ?? 0)
    const sales = Number(reg.total_sales ?? 0)
    const inc = Number(reg.total_manual_income ?? 0)
    const exp = Number(reg.total_manual_expenses ?? 0)
    setLiveExpect(init + sales + inc - exp)
    const openedAt = new Date(reg.opened_at)
    const hoursOpen = (Date.now() - openedAt.getTime()) / (1000 * 60 * 60)
    setStaleRegisterWarning(hoursOpen > 24)
  }

  const handleRegisterClosed = () => {
    setRegisterOpen(false)
    setRegisterId(null)
    setRegisterData(null)
    setShowOpenRegister(true)
    setStaleRegisterWarning(false)
    setLiveExpect(null)
  }

  const initRealtime = async () => {
    try {
      const { mode } = getNetworkState()
      const realtime = await createRealtime(mode)
      realtimeRef.current = realtime
      realtime.on("data_changed", () => {
        refetchProducts({ silent: true })
        refreshConfig()
      })
      realtime.on("register_closed", () => {
        handleRegisterClosed()
        toast.info("La caja fue cerrada desde otro dispositivo")
      })
    } catch (e) {
      console.warn("Realtime setup failed, falling back to polling", e)
    }
  }

  const subscribeRegisterChannel = async (regId: string) => {
    if (!realtimeRef.current) return
    try {
      const channel = `cash-register:${regId}`
      const res = await realtimeRef.current.subscribe(channel)
      if (!res.ok) return
      realtimeRef.current.off("totals_changed")
      realtimeRef.current.on("totals_changed", () => {
        api.getCurrentRegister().then((reg) => {
          if (reg && reg.status === 'abierta') {
            updateRegisterState(reg)
          } else if (reg && reg.status !== 'abierta') {
            handleRegisterClosed()
            toast.info("La caja fue cerrada")
          }
        }).catch((e) => console.error('[Cajero] totals_changed refresh failed:', e))
      })
    } catch {}
  }

  useEffect(() => {
    initRealtime()

    Promise.all([
      api.getCurrentRegister().then((reg) => {
        if (reg) {
          setRegisterOpen(true)
          setRegisterId(reg.id)
          updateRegisterState(reg)
          subscribeRegisterChannel(reg.id)
        }
        else { setRegisterOpen(false); setShowOpenRegister(true) }
      }).catch((e) => {
        console.error('[Cajero] getCurrentRegister failed:', e)
        toast.error('No se pudo verificar el estado de la caja. Reintentando...')
      }),
      api.getTables().then((res) => {
        const map: Record<number, string> = {}
        for (const t of res.data) map[t.table_number] = t.id
        setTableMap(map)
      }).catch((e) => { console.error('[Cajero] getTables failed:', e) }),
      api.getConfig().then((cfg) => {
        setConfig(cfg)
      }).catch((e) => { console.error('[Cajero] getConfig failed:', e) }),
      api.getTiqueteraUsers(true).then((res) => {
        setTiqueteraUsers(res.data || [])
      }).catch((e) => { console.error('[Cajero] getTiqueteraUsers failed:', e) }),
    ])

    return () => {
      if (realtimeRef.current) {
        try { realtimeRef.current.disconnect() } catch (e) { console.error('[Cajero] disconnect failed:', e) }
        realtimeRef.current = null
      }
    }
  }, [])

  const products = useMemo(() =>
    apiProducts.map((p) => ({ id: p.id, name: p.name, price: Number(p.price), category: p.categories?.name || "General", image: resolveImageUrl(p.image_url || p.image_path), description: p.description || "" })),
    [apiProducts]
  )
  const productIvaMap = useMemo(() => {
    const map: Record<string, number> = {}
    for (const p of apiProducts) map[p.id] = Number(p.iva_percentage) || 19
    return map
  }, [apiProducts])
  const categories = useMemo(() => ["Todos", ...apiCategories.map((c) => c.name)], [apiCategories])

  // Actualizar mapeo de atajos Ctrl+1..9 y Ctrl+Shift+1..6 segun las categorias disponibles (max 15)
  useEffect(() => {
    const map: Record<string, string> = {}
    categories.slice(0, 15).forEach((cat, idx) => {
      map[String(idx + 1)] = cat
    })
    categoryShortcutsRef.current = map
  }, [categories])

  // Actualizar ref de cantidad de items para atajo Enter
  useEffect(() => {
    orderItemsCountRef.current = orderItems.length
  }, [orderItems.length])

  // Atajos de teclado para cambiar de categoria rapidamente (Ctrl+1..9 y Ctrl+Shift+1..6 = 15 categorias)
  // y abrir pago con Enter
  useKeyboardShortcut(useMemo(() => ({
    'ctrl+1': () => { const cat = categoryShortcutsRef.current['1']; if (cat) setSelectedCategory(cat) },
    'ctrl+2': () => { const cat = categoryShortcutsRef.current['2']; if (cat) setSelectedCategory(cat) },
    'ctrl+3': () => { const cat = categoryShortcutsRef.current['3']; if (cat) setSelectedCategory(cat) },
    'ctrl+4': () => { const cat = categoryShortcutsRef.current['4']; if (cat) setSelectedCategory(cat) },
    'ctrl+5': () => { const cat = categoryShortcutsRef.current['5']; if (cat) setSelectedCategory(cat) },
    'ctrl+6': () => { const cat = categoryShortcutsRef.current['6']; if (cat) setSelectedCategory(cat) },
    'ctrl+7': () => { const cat = categoryShortcutsRef.current['7']; if (cat) setSelectedCategory(cat) },
    'ctrl+8': () => { const cat = categoryShortcutsRef.current['8']; if (cat) setSelectedCategory(cat) },
    'ctrl+9': () => { const cat = categoryShortcutsRef.current['9']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+1': () => { const cat = categoryShortcutsRef.current['10']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+2': () => { const cat = categoryShortcutsRef.current['11']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+3': () => { const cat = categoryShortcutsRef.current['12']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+4': () => { const cat = categoryShortcutsRef.current['13']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+5': () => { const cat = categoryShortcutsRef.current['14']; if (cat) setSelectedCategory(cat) },
    'ctrl+shift+6': () => { const cat = categoryShortcutsRef.current['15']; if (cat) setSelectedCategory(cat) },
    'enter': () => { if (orderItemsCountRef.current > 0) setPaymentModalOpen(true) },
  }), []))

  const filteredProducts = useMemo(() => products.filter((p) => {
    const matchesCat = selectedCategory === "Todos" || p.category === selectedCategory
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesCat && matchesSearch
  }), [products, selectedCategory, searchQuery])

  const paginatedProducts = useMemo(() =>
    filteredProducts.slice(0, productPage * PRODUCTS_PAGE_SIZE),
    [filteredProducts, productPage]
  )
  const hasMoreProducts = paginatedProducts.length < filteredProducts.length

  const addToOrder = useCallback((product: ProductoDisplay) => {
    setOrderItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id)
      if (existing) {
        // Add new unit to selections
        const newUnitSelections = [...(existing.unitSelections || []), {}]
        return prev.map((i) => i.product.id === product.id ? { ...i, quantity: i.quantity + 1, unitSelections: newUnitSelections } : i)
      }
      return [...prev, { product, quantity: 1, unitSelections: [{}] }]
    })
    setTimeout(() => orderEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
  }, [])

  // Resultados del buscador autocomplete (sin filtro por categoría)
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return []
    const q = searchQuery.toLowerCase()
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 10)
  }, [products, searchQuery])

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSearchSelect = useCallback((product: ProductoDisplay) => {
    addToOrder(product)
    setSearchQuery('')
    setSearchDropdownOpen(false)
    setSearchHighlighted(0)
  }, [addToOrder])

  const handleSearchKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchDropdownOpen(false)
      return
    }
    if (e.key === 'ArrowDown' && searchResults.length > 0) {
      e.preventDefault()
      setSearchHighlighted((i) => Math.min(i + 1, searchResults.length - 1))
      return
    }
    if (e.key === 'ArrowUp' && searchResults.length > 0) {
      e.preventDefault()
      setSearchHighlighted((i) => Math.max(i - 1, 0))
      return
    }
    if (e.key === 'Enter' && searchResults.length > 0) {
      e.preventDefault()
      handleSearchSelect(searchResults[searchHighlighted])
    }
  }, [searchResults, searchHighlighted, handleSearchSelect])

  const updateQuantity = useCallback((productId: string, delta: number) => {
    setOrderItems((prev) =>
      prev.map((i) => {
        if (i.product.id !== productId) return i
        const newQuantity = Math.max(0, i.quantity + delta)
        if (newQuantity === 0) return null
        // Maintain unitSelections array size
        let newUnitSelections = [...(i.unitSelections || [])]
        if (delta > 0) {
          // Adding unit: add empty selection
          newUnitSelections.push({})
        } else if (delta < 0 && newUnitSelections.length > newQuantity) {
          // Removing unit: remove last selection
          newUnitSelections = newUnitSelections.slice(0, newQuantity)
        }
        return { ...i, quantity: newQuantity, unitSelections: newUnitSelections }
      }).filter(Boolean) as ItemOrden[]
    )
  }, [])

  const updateItemPrincipio = useCallback((productId: string, principio: string) => {
    setOrderItems((prev) => prev.map((i) => i.product.id === productId ? { ...i, principio } : i))
  }, [])

  const updateItemSopa = useCallback((productId: string, sopa: string) => {
    setOrderItems((prev) => prev.map((i) => i.product.id === productId ? { ...i, sopa } : i))
  }, [])

  const updateUnitSelection = useCallback((productId: string, unitIndex: number, field: 'principio' | 'sopa', value: string) => {
    setOrderItems((prev) => prev.map((i) => {
      if (i.product.id !== productId) return i
      const unitSelections = [...(i.unitSelections || [])]
      // Ensure array has enough entries
      while (unitSelections.length <= unitIndex) {
        unitSelections.push({})
      }
      unitSelections[unitIndex] = { ...unitSelections[unitIndex], [field]: value }
      return { ...i, unitSelections }
    }))
  }, [])

  const handleInvoiceField = (field: keyof InvoiceData, value: string) => setInvoiceData((prev) => ({ ...prev, [field]: value }))

  const handleOpenRegister = async () => {
    const amount = Number(initialAmount)
    if (!initialAmount || isNaN(amount) || amount <= 0) {
      toast.error("Debe ingresar un monto de apertura válido mayor a $0")
      return
    }
    if (amount < 1000) {
      toast.error("El monto de apertura debe ser al menos $1,000")
      return
    }
    setOpeningRegister(true)
    try {
      const reg = await api.openRegister({ initial_amount: amount })
      setRegisterOpen(true)
      setShowOpenRegister(false)
      updateRegisterState(reg)
      subscribeRegisterChannel(reg.id)
      toast.success("Caja abierta exitosamente")
    } catch (e: any) { toast.error(e.message || "Error al abrir caja") }
    finally { setOpeningRegister(false) }
  }

  const handleAutoCloseStale = async () => {
    setClosingStale(true)
    try {
      const result = await api.autoCloseRegisters()
      toast.success(result.message)
      handleRegisterClosed()
    } catch (e: any) { toast.error(e.message || "Error al cerrar cajas vencidas") }
    finally { setClosingStale(false) }
  }

  const refreshLiveTotals = async () => {
    try {
      const reg = await api.getCurrentRegister()
      if (reg) {
        const init = Number(reg.initial_amount ?? 0)
        const sales = Number(reg.total_sales ?? 0)
        const inc = Number(reg.total_manual_income ?? 0)
        const exp = Number(reg.total_manual_expenses ?? 0)
        setLiveExpect(init + sales + inc - exp)
      }
    } catch {}
  }

  const handleManualMovement = async () => {
    const amount = Number(movementAmount)
    if (!movementAmount || isNaN(amount) || amount <= 0) {
      toast.error("Debe ingresar un monto válido mayor a $0")
      return
    }
    if (!movementDesc.trim()) {
      toast.error("Debe ingresar un motivo o descripción")
      return
    }
    setProcessingMovement(true)
    try {
      await api.createRegisterMovement({
        type: showMovementForm === "ingreso" ? "ingreso_manual" : "egreso_manual",
        amount,
        description: movementDesc.trim(),
      })
      toast.success(`${showMovementForm === "ingreso" ? "Ingreso" : "Egreso"} registrado: ${formatCOP(amount)}`)
      refreshLiveTotals()
      setShowMovementForm(null)
      setMovementAmount("")
      setMovementDesc("")
    } catch (e: any) { toast.error(e.message || "Error al registrar movimiento") }
    finally { setProcessingMovement(false) }
  }

  const goToCierre = () => router.push("/dashboard/caja")

  const [savingDraft, setSavingDraft] = useState(false)

  const activeTableNumber = tableNumber || manualTableNumber

  const handleSaveDraft = async () => {
    if (orderItems.length === 0 || !user) return
    setSavingDraft(true)
    try {
      const tableId = activeTableNumber ? tableMap[Number(activeTableNumber)] : undefined
      // Create items with individual unit selections (each unit becomes a separate item)
      const items: { product_id: string; quantity: number; unit_price: number; notes?: string; principle?: string; soup?: string }[] = []
      for (const i of orderItems) {
        const unitSelections = i.unitSelections || []
        if (unitSelections.length > 0 && !isBeverageCategory(i.product.category)) {
          // Create one item per unit with individual principle/soup
          for (let idx = 0; idx < i.quantity; idx++) {
            const sel = unitSelections[idx] || {}
            items.push({
              product_id: i.product.id,
              quantity: 1,
              unit_price: i.product.price,
              notes: i.notes || undefined,
              principle: sel.principio || undefined,
              soup: sel.sopa || undefined,
            })
          }
        } else {
          // Single item without principle/soup or beverage
          items.push({
            product_id: i.product.id,
            quantity: i.quantity,
            unit_price: i.product.price,
            notes: i.notes || undefined,
          })
        }
      }
      await api.createOrder({
        table_id: tableId || undefined,
        notes: additionalNotes || undefined,
        items,
        discount: discountAmount,
        delivery_fee: deliveryFeeAmount,
        container_fee: containerFeeAmount,
      })
      setOrderItems([])
      setAdditionalNotes("")
      setDiscount("")
      setDeliveryFee("")
      setContainerFee("")
      toast.success("Orden guardada exitosamente")
    } catch (e: any) { toast.error(e.message || "Error al guardar orden") }
    finally { setSavingDraft(false) }
  }

  const handleReprintKitchen = async () => {
    if (!lastKitchenTicket) return
    try {
      if (isTauri()) {
        await syncKitchenPrinter()
      }
      const kitchenConfig = await getKitchenPrinter()
      if (!kitchenConfig) {
        toast.warning("No hay impresora de cocina configurada. Configurala en Configuración > Impresora de Cocina.")
        return
      }
      const result = await printKitchenOrderNative(lastKitchenTicket)
      if (result.success) {
        toast.success("Comanda reenviada a cocina")
      } else {
        toast.warning(result.message || "La comanda no se pudo imprimir")
      }
    } catch (e: any) {
      toast.error(tauriErrorMessage(e) || "Error al reimprimir comanda")
    }
  }

  const handleConfirmPayment = async (splits: { type: string; amount: number; reference?: string; tiquetera_user_id?: string }[]) => {
    if (orderItems.length === 0 || !user || splits.length === 0) return
    setProcessing(true)
    try {
      const tableId = activeTableNumber ? tableMap[Number(activeTableNumber)] : undefined
      // Create items with individual unit selections (each unit becomes a separate item)
      const items: { product_id: string; quantity: number; unit_price: number; notes?: string; principle?: string; soup?: string }[] = []
      for (const i of orderItems) {
        const unitSelections = i.unitSelections || []
        if (unitSelections.length > 0 && !isBeverageCategory(i.product.category)) {
          // Create one item per unit with individual principle/soup
          for (let idx = 0; idx < i.quantity; idx++) {
            const sel = unitSelections[idx] || {}
            items.push({
              product_id: i.product.id,
              quantity: 1,
              unit_price: i.product.price,
              notes: i.notes || undefined,
              principle: sel.principio || undefined,
              soup: sel.sopa || undefined,
            })
          }
        } else {
          // Single item without principle/soup or beverage
          items.push({
            product_id: i.product.id,
            quantity: i.quantity,
            unit_price: i.product.price,
            notes: i.notes || undefined,
          })
        }
      }
      const order = await api.createOrder({
        table_id: tableId || undefined,
        notes: additionalNotes || undefined,
        items,
        discount: discountAmount,
        delivery_fee: deliveryFeeAmount,
        container_fee: containerFeeAmount,
      })
      const hasCustomerData = !!invoiceData.clientName

      // Prepend tiquetera split when a subscription user is selected,
      // but avoid duplicating it if the caller already included it.
      let finalSplits = [...splits]
      if (selectedTiquetera && tiqueteraCovered > 0 && !splits.some((s) => s.type === "tiquetera")) {
        finalSplits.unshift({
          type: "tiquetera",
          amount: tiqueteraCovered,
          reference: selectedTiquetera.name,
          tiquetera_user_id: selectedTiquetera.id,
        })
      }

      const paymentResult = await api.createMixedPayment({
        order_id: order.id, splits: finalSplits,
        customer_name: hasCustomerData ? invoiceData.clientName : (selectedTiquetera?.name || undefined),
        customer_document_type: hasCustomerData ? invoiceData.docType : undefined,
        customer_document_number: hasCustomerData ? invoiceData.docNumber : undefined,
        customer_email: invoiceData.clientEmail || undefined,
        customer_phone: invoiceData.clientPhone || undefined,
        customer_address: invoiceData.clientAddress || undefined,
      })
      let invoiceId = ""
      const invoice = await api.getInvoiceByOrderId(order.id)
      if (invoice) {
        invoiceId = invoice.id
      }
      const change = (paymentResult as any)?.change || 0
      setPendingChange(change > 0 ? change : null)
      const kitchenPayload: KitchenPrintPayload = {
        business_name: config?.business_name || "Restaurante",
        nit: config?.nit || "",
        address: config?.address || "",
        phone: config?.phone || "",
        order_number: order.id.slice(0, 8).toUpperCase(),
        created_at: new Date().toISOString(),
        table_number: activeTableNumber || undefined,
        customer_name: invoiceData.clientName || undefined,
          notes: additionalNotes || undefined,
          items: (() => {
            const kitchenItems: { name: string; quantity: number; notes?: string; principle?: string; soup?: string }[] = []
            for (const i of orderItems) {
              const unitSelections = i.unitSelections || []
              if (unitSelections.length > 0 && !isBeverageCategory(i.product.category)) {
                for (let idx = 0; idx < i.quantity; idx++) {
                  const sel = unitSelections[idx] || {}
                  kitchenItems.push({
                    name: i.product.name,
                    quantity: 1,
                    notes: i.notes || undefined,
                    principle: sel.principio || undefined,
                    soup: sel.sopa || undefined,
                  })
                }
              } else {
                kitchenItems.push({
                  name: i.product.name,
                  quantity: i.quantity,
                  notes: i.notes || undefined,
                })
              }
            }
            return kitchenItems
          })(),
      }
      setLastKitchenTicket(kitchenPayload)

      // Imprimir comanda en cocina y mostrar confirmación combinada (pago + cocina).
      // El pago ya quedó registrado; si la impresora falla, se informa pero no se bloquea.
      let kitchenStatus: { ok: boolean; message: string; paper?: "ok" | "low" | "out" | null } = { ok: false, message: "" }
      if (isTauri()) {
        try {
          await syncKitchenPrinter()
          const result = await printKitchenOrderNative(kitchenPayload)
          kitchenStatus = { ok: result.success, message: result.message, paper: result.paper as any }
        } catch (e) {
          kitchenStatus = { ok: false, message: tauriErrorMessage(e) }
        }
      }

      const mainMsg = invoice
        ? (hasCustomerData ? `Factura ${invoice.invoice_number} generada` : "Pago procesado exitosamente")
        : "Pago procesado exitosamente"
      const changeText = change > 0 ? `Cambio: ${formatCOP(change)}` : ""
      if (kitchenStatus.ok) {
        if (kitchenStatus.paper === "out") {
          toast.warning(`${mainMsg}\n${changeText}\n⚠️ Comanda enviada pero la impresora de cocina NO TIENE PAPEL`)
        } else if (kitchenStatus.paper === "low") {
          toast.warning(`${mainMsg}\n${changeText}\n⚠️ Comanda enviada. La impresora de cocina tiene poco papel`)
        } else {
          toast.success(`${mainMsg}\n${changeText}\n🖨️ ${kitchenStatus.message || "Comanda enviada a cocina"}`)
        }
      } else if (kitchenStatus.message) {
        // Impresión de cocina falló o no hay impresora configurada, pero el pago sí quedó.
        toast.warning(`${mainMsg}\n${changeText}\n⚠️ ${kitchenStatus.message}`)
      } else {
        toast.success(`${mainMsg}\n${changeText}`)
      }

      setOrderItems([])
      setAdditionalNotes("")
      setDiscount("")
      setDeliveryFee("")
      setContainerFee("")
      setSelectedTiqueteraId("")
      setPaymentModalOpen(false)
      refreshLiveTotals()
      const params = new URLSearchParams()
      if (change > 0) params.set("change", String(change))
      params.set("autoPrint", "true")
      if (invoiceId) {
        params.set("id", invoiceId)
        router.push(`/recibo?${params}`)
      }
    } catch (e: any) { toast.error(e.message || "Error al procesar pago") }
    finally { setProcessing(false) }
  }

  // IVA temporarily disabled until DIAN integration
  const includeIva = false
  const { subtotal, iva_total: iva, total } = useMemo(
    () => generateInvoiceSummary(orderItems.map((i) => ({ quantity: i.quantity, unit_price: i.product.price, iva_percentage: includeIva ? productIvaMap[i.product.id] : 0 }))),
    [orderItems, productIvaMap]
  )
  const discountAmount = Math.max(0, Number(discount) || 0)
  const deliveryFeeAmount = Math.max(0, Number(deliveryFee) || 0)
  const containerFeeAmount = Math.max(0, Number(containerFee) || 0)
  const feesTotal = deliveryFeeAmount + containerFeeAmount
  const finalTotal = Math.max(0, total - discountAmount + feesTotal)

  const selectedTiquetera = useMemo(() =>
    tiqueteraUsers.find((u) => u.id === selectedTiqueteraId) || null,
    [tiqueteraUsers, selectedTiqueteraId]
  )
  const tiqueteraCovered = selectedTiquetera ? Math.max(0, total - discountAmount) : 0
  const tiqueteraRemaining = selectedTiquetera ? feesTotal : 0

  const principioOpts = useMemo(() =>
    (config?.principio_options || "Carne,Pollo,Pescado,Cerdo").split(",").map((s) => s.trim()).filter(Boolean),
    [config?.principio_options]
  )
  const sopaOpts = useMemo(() =>
    (config?.sopa_options || "Verduras,Sancocho,Lentejas,Sopa de pollo").split(",").map((s) => s.trim()).filter(Boolean),
    [config?.sopa_options]
  )

  if (registerOpen === null || productsLoading) {
    return <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm gap-2"><Loader2 className="h-4 w-4 animate-spin" />Cargando...</div>
  }

  if (showOpenRegister) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <div className="bg-card border border-border rounded-2xl p-8 max-w-sm w-full shadow-lg space-y-6">
          <div className="text-center">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary mb-4">
              <DollarSign className="h-7 w-7 text-primary-foreground" />
            </div>
            <h2 className="text-xl font-bold">Apertura de Caja</h2>
            <p className="text-sm text-muted-foreground mt-1">Ingresa el monto inicial para abrir la caja registradora</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Monto inicial ({CURRENCY}) <span className="text-destructive">*</span></label>
            <input type="number" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleOpenRegister(); }}
              placeholder="Ej: 200000"
              min="1000" step="100"
              className="w-full h-11 px-3 text-lg font-bold text-center rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50" />
            <p className="text-xs text-muted-foreground mt-1.5 text-center">Mínimo $1,000 COP. Este es el dinero con que inicia su turno.</p>
          </div>
          <Button className="w-full h-11 text-base" onClick={handleOpenRegister} disabled={openingRegister || !initialAmount}>
            {openingRegister ? <Loader2 className="h-5 w-5 animate-spin" /> : "Abrir Caja"}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      {staleRegisterWarning && (
        <div className="bg-amber-950/30 border-b border-amber-800/50 px-4 py-2.5 flex items-center justify-between text-sm">
          <span className="text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Esta caja lleva abierta más de 24 horas. Se recomienda cerrarla.
          </span>
          <button onClick={handleAutoCloseStale} disabled={closingStale}
            className="px-3 py-1 text-xs rounded bg-amber-700/50 text-amber-200 hover:bg-amber-700/80 transition-colors disabled:opacity-50">
            {closingStale ? "Cerrando..." : "Cerrar ahora"}
          </button>
        </div>
      )}
      {isOffline && (
        <div className="bg-amber-950/30 border-b border-amber-800/50 px-4 py-2.5 flex items-center text-sm">
          <WifiOff className="h-4 w-4 text-amber-400 mr-2" />
          <span className="text-amber-300">Modo offline — Solo pagos en efectivo. {pendingCount > 0 ? `${pendingCount} operaciones pendientes de sincronizar.` : ''}</span>
        </div>
      )}
      {pendingChange !== null && pendingChange > 0 && (
        <div className="bg-green-900/40 border-b border-green-600/50 px-4 py-2.5 flex items-center justify-between text-sm">
          <span className="text-green-300 font-semibold flex items-center gap-2">
            <DollarSign className="h-4 w-4" />
            Devolver cambio al cliente: {formatCOP(pendingChange)}
          </span>
          <button onClick={() => setPendingChange(null)}
            className="px-3 py-1 text-xs rounded bg-green-700/50 text-green-100 hover:bg-green-700/80 transition-colors">
            Entregado
          </button>
        </div>
      )}
      <div className="flex h-full w-full overflow-hidden">
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-border space-y-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative flex-1" ref={searchContainerRef}>
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input placeholder="Buscar plato, bebida..." value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSearchDropdownOpen(e.target.value.trim().length > 0)
                    setSearchHighlighted(0)
                  }}
                  onFocus={() => { if (searchQuery.trim()) setSearchDropdownOpen(true) }}
                  onKeyDown={handleSearchKeyDown}
                  className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/50 focus:bg-background transition-all" />
                {searchDropdownOpen && searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-50 max-h-72 overflow-auto">
                    {searchResults.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSearchSelect(p)}
                        className={cn(
                          "w-full flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted text-left",
                          idx === searchHighlighted && "bg-muted"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate">{p.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0">{p.category}</span>
                        </div>
                        {selectedTiquetera ? (
                          <span className="text-xs font-medium text-amber-600 shrink-0">Tiquetera</span>
                        ) : (
                          <span className="text-xs font-medium text-primary shrink-0">{formatCOP(p.price)}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowMovementForm("ingreso")} className="shrink-0 text-green-600 border-green-500/30 hover:bg-green-500/10">
                <ArrowDownToLine className="h-3.5 w-3.5 mr-1" /> Ingreso
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowMovementForm("egreso")} className="shrink-0 text-red-500 border-red-500/30 hover:bg-red-500/10">
                <ArrowUpFromLine className="h-3.5 w-3.5 mr-1" /> Egreso
              </Button>
              <Button variant="outline" size="sm" onClick={goToCierre} className="shrink-0 text-destructive border-destructive/30 hover:bg-destructive/10">
                <LogOut className="h-3.5 w-3.5 mr-1" /> Cerrar caja
              </Button>
              {liveExpect !== null && (
                <span className="shrink-0 text-xs text-muted-foreground bg-muted/50 px-2 py-1 rounded font-medium tabular-nums">
                  Caja esperada: {formatCOP(liveExpect)}
                </span>
              )}
            </div>
            {showMovementForm && (
              <div className="flex items-end gap-2 p-3 rounded-lg border border-border bg-muted/30">
                <div className="flex-1 space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">
                    {showMovementForm === "ingreso" ? "Monto del ingreso" : "Monto del egreso"} ({CURRENCY})
                  </label>
                  <input type="number" value={movementAmount} onChange={(e) => setMovementAmount(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleManualMovement(); }}
                    placeholder="0" min="1"
                    className="w-full h-8 px-2 text-sm rounded border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                </div>
                <div className="flex-[2] space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">Motivo</label>
                  <input value={movementDesc} onChange={(e) => setMovementDesc(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleManualMovement(); }}
                    placeholder={showMovementForm === "ingreso" ? "Ej: Recarga de efectivo" : "Ej: Pago a proveedor"}
                    className="w-full h-8 px-2 text-sm rounded border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                </div>
                <Button size="sm" onClick={handleManualMovement} disabled={processingMovement}
                  className={showMovementForm === "ingreso" ? "bg-green-600 hover:bg-green-500" : "bg-red-600 hover:bg-red-500"}>
                  {processingMovement ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (showMovementForm === "ingreso" ? "Registrar ingreso" : "Registrar egreso")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setShowMovementForm(null); setMovementAmount(""); setMovementDesc("") }}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <CategorySlider categories={categories} selected={selectedCategory} onSelect={setSelectedCategory} />
          </div>
          <div className="flex-1 overflow-auto p-4">
            {filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                <UtensilsCrossed className="h-10 w-10 opacity-30" />
                <p className="text-sm">No se encontraron productos para "{searchQuery}"</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                  {paginatedProducts.map((product) => (
                    <ProductCard key={product.id} product={product} onAdd={() => addToOrder(product)} onImageClick={() => setDetailProduct(product)} hidePrice={!!selectedTiquetera} />
                  ))}
                </div>
                {hasMoreProducts && (
                  <div className="flex justify-center py-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setProductPage((p) => p + 1)}
                    >
                      Mostrar más ({filteredProducts.length - paginatedProducts.length} restantes)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="w-[25%] min-w-[18rem] max-w-[26rem] border-l border-border bg-card flex flex-col shrink-0">
          <div className="px-4 py-3.5 border-b border-border flex items-center justify-between shrink-0">
            <h2 className="font-bold text-base">Orden actual</h2>
            <input type="number" value={manualTableNumber} onChange={(e) => setManualTableNumber(e.target.value)}
              placeholder="Mesa #" min="1"
              className="w-20 h-7 text-xs text-center rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col min-h-0 min-w-0">
            <div className="shrink-0 min-w-0 px-4 py-3 min-h-[8rem]">
              {orderItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center min-h-[8rem] text-muted-foreground gap-2 py-10">
                  <UtensilsCrossed className="h-8 w-8 opacity-25" />
                  <p className="text-xs">Agrega productos a la orden</p>
                </div>
              ) : (
                <>
                  {orderItems.map((item) => (
                    <OrderItemRow
                      key={item.product.id}
                      item={item}
                      onUpdate={(delta) => updateQuantity(item.product.id, delta)}
                      onNotesChange={(notes) => setOrderItems((prev) => prev.map((i) => i.product.id === item.product.id ? { ...i, notes } : i))}
                      onUnitSelectionChange={(unitIndex, field, value) => updateUnitSelection(item.product.id, unitIndex, field, value)}
                      principioOpts={principioOpts}
                      sopaOpts={sopaOpts}
                      hidePrice={!!selectedTiquetera}
                    />
                  ))}
                  <div ref={orderEndRef} />
                </>
              )}
            </div>
            <div className="shrink-0 min-w-0 border-t border-border p-5 space-y-5">
            <div className="space-y-2 min-w-0">
              {!selectedTiquetera && (
                <>
                  <div className="flex justify-between gap-2 text-sm text-muted-foreground min-w-0"><span className="truncate">Subtotal</span><span className="tabular-nums shrink-0">{formatCOP(subtotal)}</span></div>
                  <div className="flex justify-between gap-2 text-sm text-muted-foreground min-w-0"><span className="truncate">IVA</span><span className="tabular-nums shrink-0">{formatCOP(iva)}</span></div>
                  {!includeIva && (
                    <div className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-1">IVA deshabilitado globalmente</div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-muted-foreground">Descuento ({CURRENCY})</label>
                    <input type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)}
                      placeholder="0"
                      className="w-full h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between gap-2 text-sm text-green-600 min-w-0"><span className="truncate">Descuento aplicado</span><span className="tabular-nums shrink-0">-{formatCOP(discountAmount)}</span></div>
                  )}
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">Domicilio ({CURRENCY})</label>
                  <input type="number" min={0} value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)}
                    placeholder="0"
                    className="w-full h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">Recipiente ({CURRENCY})</label>
                  <input type="number" min={0} value={containerFee} onChange={(e) => setContainerFee(e.target.value)}
                    placeholder="0"
                    className="w-full h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                </div>
              </div>
              {feesTotal > 0 && (
                <div className="flex justify-between gap-2 text-sm text-muted-foreground min-w-0"><span className="truncate">Domicilio + Recipiente</span><span className="tabular-nums shrink-0">{formatCOP(feesTotal)}</span></div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">Tiquetera</label>
                <select
                  value={selectedTiqueteraId}
                  onChange={(e) => setSelectedTiqueteraId(e.target.value)}
                  className="w-full h-8 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                  <option value="">Sin tiquetera</option>
                  {tiqueteraUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({Math.max(0, u.meals_total - u.meals_used)} alm. disponibles)
                    </option>
                  ))}
                </select>
              </div>
              {selectedTiquetera && (
                <div className="space-y-1 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                  <div className="flex justify-between gap-2">
                    <span>Productos cubiertos (tiquetera):</span>
                    <span className="font-semibold">{formatCOP(tiqueteraCovered)}</span>
                  </div>
                  {tiqueteraRemaining > 0 && (
                    <div className="flex justify-between gap-2 text-destructive">
                      <span>Adicionales por cobrar:</span>
                      <span className="font-semibold">{formatCOP(tiqueteraRemaining)}</span>
                    </div>
                  )}
                </div>
              )}

              {!selectedTiquetera && (
                <div className="flex justify-between gap-2 font-bold text-lg pt-2 border-t-2 border-border min-w-0"><span className="truncate">Total</span><span className="tabular-nums text-primary shrink-0">{formatCOP(finalTotal)}</span></div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Notas adicionales</label>
                <textarea value={additionalNotes} onChange={(e) => setAdditionalNotes(e.target.value)} placeholder="Instrucciones especiales..." rows={2}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all" />
              </div>
            </div>

            <div className="space-y-3 border border-border/60 rounded-xl p-4 bg-muted/20">
              <p className="text-sm font-semibold text-foreground">Datos del cliente</p>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre / Razón social</label>
                <input value={invoiceData.clientName} onChange={(e) => handleInvoiceField("clientName", e.target.value)}
                  placeholder="Nombre del cliente" className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
              </div>
              <div className="flex gap-3">
                <div className="w-28 shrink-0">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Tipo</label>
                  <select value={invoiceData.docType} onChange={(e) => handleInvoiceField("docType", e.target.value)}
                    className="w-full h-9 px-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50">
                    {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">NIT / Documento</label>
                  <input value={invoiceData.docNumber} onChange={(e) => handleInvoiceField("docNumber", e.target.value)}
                    placeholder="222222222" className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                </div>
              </div>
              <button onClick={() => setShowInvoiceFields((v) => !v)}
                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2">
                {showInvoiceFields ? "Ocultar" : "Más datos"} (email, teléfono, dirección)
              </button>
              {showInvoiceFields && (
                <div className="space-y-3 pt-2 border-t border-border/40">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Correo electrónico</label>
                    <input value={invoiceData.clientEmail} onChange={(e) => handleInvoiceField("clientEmail", e.target.value)}
                      placeholder="email@cliente.com" className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Teléfono</label>
                    <input value={invoiceData.clientPhone} onChange={(e) => handleInvoiceField("clientPhone", e.target.value)}
                      placeholder="Opcional" className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Dirección</label>
                    <input value={invoiceData.clientAddress} onChange={(e) => handleInvoiceField("clientAddress", e.target.value)}
                      placeholder="Opcional" className="w-full h-9 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/50" />
                  </div>
                </div>
              )}
            </div>

          </div>
          </div>
          <div className="shrink-0 border-t border-border p-4 space-y-3 min-w-0">
            <div className="grid grid-cols-2 gap-3">
              <button disabled={orderItems.length === 0 || savingDraft} onClick={handleSaveDraft}
                className="flex items-center justify-center gap-2 py-3 rounded-lg border-2 border-border text-sm font-semibold hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                {savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
              </button>
              {selectedTiquetera && tiqueteraRemaining === 0 ? (
                <button disabled={orderItems.length === 0} onClick={() => handleConfirmPayment([{ type: "tiquetera", amount: tiqueteraCovered, reference: selectedTiquetera.name, tiquetera_user_id: selectedTiquetera.id }])}
                  className="flex items-center justify-center gap-2 py-3 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                  <Ticket className="h-5 w-5" /> Registrar almuerzo
                </button>
              ) : (
                <button disabled={orderItems.length === 0} onClick={() => setPaymentModalOpen(true)}
                  className="flex items-center justify-center gap-2 py-3 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                  <CreditCard className="h-5 w-5" /> {selectedTiquetera ? `Cobrar diferencia` : "Pagar"}
                </button>
              )}
            </div>
            {lastKitchenTicket && (
              <button onClick={handleReprintKitchen}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-border text-sm font-semibold hover:bg-muted transition-colors">
                <Printer className="h-4 w-4" /> Reimprimir comanda de cocina
              </button>
            )}
          </div>
        </div>
      </div>
      <MixedPaymentModal open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} total={selectedTiquetera ? tiqueteraRemaining : finalTotal} onConfirm={handleConfirmPayment} processing={processing} isOffline={isOffline} />

      {/* Dialog de detalle de producto */}
      <Dialog open={!!detailProduct} onOpenChange={(open) => { if (!open) setDetailProduct(null) }}>
        <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden bg-card border-border">
          {detailProduct && (
            <>
              <div className="relative aspect-[4/3] bg-muted">
                {detailProduct.image ? (
                  <Image src={detailProduct.image} alt={detailProduct.name} fill className="object-cover" priority />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground/30">
                    <UtensilsCrossed className="h-16 w-16" />
                  </div>
                )}
                <span className="absolute top-3 left-3 bg-black/60 text-white text-xs font-medium px-2.5 py-1 rounded-full backdrop-blur-sm">
                  {detailProduct.category}
                </span>
              </div>
              <div className="p-5 space-y-3">
                <DialogHeader className="p-0">
                  <DialogTitle className="text-xl">{detailProduct.name}</DialogTitle>
                </DialogHeader>
                {detailProduct.description ? (
                  <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                    {detailProduct.description}
                  </DialogDescription>
                ) : (
                  <DialogDescription className="text-sm text-muted-foreground/50 italic">
                    Sin descripción
                  </DialogDescription>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-border">
                  {!selectedTiquetera && (
                    <span className="text-lg font-bold text-primary">{formatCOP(detailProduct.price)}</span>
                  )}
                  <Button size="sm" onClick={() => { addToOrder(detailProduct); setDetailProduct(null) }}
                    className="gap-1.5 ml-auto">
                    <Plus className="h-4 w-4" /> Agregar
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

export default function CajeroPage() {
  return (
    <Suspense fallback={
      <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm">Cargando...</div>
    }>
      <CajeroContent />
    </Suspense>
  )
}
