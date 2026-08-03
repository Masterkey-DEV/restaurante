"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import {
  LayoutDashboard, Utensils, Package, Table2, Users, Settings, ChefHat, BarChart3,
} from "lucide-react"
import { cn } from "@/lib/utils"

type Tab = "dashboard" | "productos" | "inventario" | "mesas" | "personal" | "config" | "recetas" | "reportes"

const TABS: { key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "productos", label: "Productos", icon: Utensils },
  { key: "inventario", label: "Inventario", icon: Package },
  { key: "recetas", label: "Recetas", icon: ChefHat },
  { key: "mesas", label: "Mesas", icon: Table2 },
  { key: "personal", label: "Personal", icon: Users },
  { key: "config", label: "Configuración", icon: Settings },
  { key: "reportes", label: "Reportes", icon: BarChart3 },
]

const DashboardPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.DashboardPanel })), { ssr: false })
const ProductosPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.ProductosPanel })), { ssr: false })
const InventarioPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.InventarioPanel })), { ssr: false })
const RecetasPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.RecetasPanel })), { ssr: false })
const MesasPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.MesasPanel })), { ssr: false })
const PersonalPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.PersonalPanel })), { ssr: false })
const ConfigPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.ConfigPanel })), { ssr: false })
const ReportesPanel = dynamic(() => import("./_panels").then((m) => ({ default: m.ReportesPanel })), { ssr: false })

const PANELS: Record<Tab, React.ComponentType<{ setTab?: (tab: string) => void }>> = {
  dashboard: DashboardPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  productos: ProductosPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  inventario: InventarioPanel,
  recetas: RecetasPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  mesas: MesasPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  personal: PersonalPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  config: ConfigPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
  reportes: ReportesPanel as unknown as React.ComponentType<{ setTab?: (tab: string) => void }>,
}

export default function GerentePage() {
  const [tab, setTab] = useState<Tab>("dashboard")
  const ActivePanel = PANELS[tab]

  return (
    <div className="h-full w-full overflow-hidden flex flex-col p-4 md:p-6">
      <h1 className="text-xl md:text-2xl font-bold mb-4 md:mb-6 shrink-0">Panel de Administración</h1>
      <div className="flex gap-2 mb-4 md:mb-6 overflow-x-auto pb-1 shrink-0">
        {TABS.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={cn("flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0",
                tab === t.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground border border-border hover:bg-accent")}>
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          )
        })}
      </div>
      <div className="flex-1 overflow-auto min-h-0 -mx-4 px-4 md:-mx-6 md:px-6">
        <ActivePanel setTab={(t) => setTab(t as Tab)} />
      </div>
    </div>
  )
}
