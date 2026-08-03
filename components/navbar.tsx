"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Calendar, Utensils, ChefHat, Package, BarChart3, LogOut, User, Settings, DollarSign, FileText, Ticket, Info } from "lucide-react"
import { cn } from "@/lib/utils"
import { useAuth } from "@/components/auth-provider"
import { ThemeToggle } from "@/components/theme-toggle"

export function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, loading, logout } = useAuth()

  if (pathname === "/login") return null

  const handleLogout = () => {
    logout()
    router.push("/login")
  }

  const roleNavItems = () => {
    if (!user) return []
    switch (user.role) {
      case "gerente":
        return [
          { href: "/gerente", label: "Administrar", icon: Settings },
          { href: "/reports", label: "Reportes", icon: BarChart3 },
          { href: "/configuracion/dosbit", label: "DOSBIT", icon: Info },
        ]
      case "cajero":
        return [
          { href: "/cajero", label: "Ventas", icon: DollarSign },
          { href: "/tables", label: "Mesas", icon: Utensils },
          { href: "/cajero/tiquetera", label: "Tiquetera", icon: Ticket },
          { href: "/cajero/invoices", label: "Facturas", icon: FileText },
        ]
      case "cocinero":
        return [
          { href: "/cocina", label: "Cocina", icon: ChefHat },
        ]
      default:
        return []
    }
  }

  return (
    <header className="shrink-0 z-50 w-full border-b border-border bg-card">
      <div className="flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link href={user?.role === "gerente" ? "/gerente" : user?.role === "cocinero" ? "/cocina" : "/cajero"} className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-primary-foreground">
              <Calendar className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold text-primary">RestoPro</span>
          </Link>

          {user && (
            <nav className="hidden md:flex items-center gap-1">
              {roleNavItems().map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/")
                return (
                  <Link key={item.href} href={item.href}
                    className={cn("flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors",
                      isActive ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                )
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          {loading ? null : user ? (
            <>
              <div className="rounded-lg bg-primary px-4 py-2 text-sm">
                <span className="text-primary-foreground/80">
                  <User className="h-3.5 w-3.5 inline mr-1" />
                  {user.name}
                </span>
                <span className="ml-2 text-xs bg-primary-foreground/20 px-1.5 py-0.5 rounded">
                  {user.role}
                </span>
              </div>
              <button onClick={handleLogout} className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors" title="Cerrar sesión">
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Link href="/login" className="text-sm font-medium text-primary hover:underline">Iniciar sesión</Link>
          )}
        </div>
      </div>
    </header>
  )
}
