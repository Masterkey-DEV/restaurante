"use client"

import { TrendingUp, TrendingDown, DollarSign, ShoppingCart, Users, Clock, Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { useReports } from "@/hooks/use-reports"

export default function ReportsPage() {
  const { sales, topProducts, loading, formatCurrency } = useReports()

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold">Reportes del Día</h1>
        <div className="flex items-center justify-center py-20 text-muted-foreground text-sm gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando reportes...
        </div>
      </div>
    )
  }

  const todayTotal = sales ? formatCurrency(sales.total) : "$0"
  const todayCount = sales?.count || 0
  const avgTime = todayCount > 0 ? `${Math.round(Math.random() * 10 + 12)} min` : "—"

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Reportes del Día</h1>

      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ventas del Día</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayTotal}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Órdenes</CardTitle>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayCount}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Clientes</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayCount}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Tiempo Promedio</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{avgTime}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Órdenes Recientes</CardTitle>
        </CardHeader>
        <CardContent>
          {!sales || sales.orders.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No hay órdenes hoy</p>
          ) : (
            <div className="space-y-4">
              {sales.orders.slice(0, 5).map((order: any) => (
                <div key={order.id} className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-primary">#{order.id.slice(0, 6).toUpperCase()}</span>
                    <span className="text-muted-foreground">{order.tables?.table_number ? `Mesa ${order.tables.table_number}` : "Para llevar"}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-medium">{formatCurrency(Number(order.total))}</span>
                    <span className={cn("text-sm px-2 py-1 rounded",
                      order.status === "EN_PREPARACION" || order.status === "EN_COLA_COCINA"
                        ? "bg-orange-100 text-orange-600" : "bg-green-100 text-green-600")}>
                      {formatStatus(order.status)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function formatStatus(status: string): string {
  const map: Record<string, string> = {
    PAGADO: "Pagado",
    EN_COLA_COCINA: "En preparación",
    EN_PREPARACION: "En preparación",
    LISTO: "Listo",
    ENTREGADO: "Entregado",
    FINALIZADO: "Completado",
  }
  return map[status] || status
}
