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

const PANELS: Record<Tab, React.ComponentType> = {
  dashboard: DashboardPanel,
  productos: ProductosPanel,
  inventario: InventarioPanel,
  recetas: RecetasPanel,
  mesas: MesasPanel,
  personal: PersonalPanel,
  config: ConfigPanel,
  reportes: ReportesPanel,
}

export default function GerentePage() {
  const [tab, setTab] = useState<Tab>("dashboard")
  const ActivePanel = PANELS[tab]

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Panel de Administración</h1>
      <div className="flex gap-2 mb-6 flex-wrap">
        {TABS.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={cn("flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                tab === t.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground border border-border hover:bg-accent")}>
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          )
        })}
      </div>
      <ActivePanel />
    </div>
  )
}
