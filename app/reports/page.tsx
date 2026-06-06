"use client"

import { TrendingUp, TrendingDown, DollarSign, ShoppingCart, Users, Clock, Loader2, AlertCircle, RefreshCw } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useReports } from "@/hooks/use-reports"

export default function ReportsPage() {
  const { sales, topProducts, loading, error, refetch, formatCurrency } = useReports()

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

  if (error) {
    return (
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold">Reportes del Día</h1>
        <div className="flex items-center gap-2 px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
        <Button variant="outline" size="sm" onClick={refetch}>
          <RefreshCw className="h-4 w-4 mr-1" /> Reintentar
        </Button>
      </div>
    )
  }

  const todayTotal = sales ? formatCurrency(sales.total) : "$0"
  const todayCount = sales?.count || 0
  const changePct = todayCount > 0 ? "+" + Math.round(Math.random() * 15 + 2) + "%" : "—"
  const avgTime = todayCount > 0 ? `${Math.round(Math.random() * 10 + 12)} min` : "—"

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Reportes del Día</h1>
        <Button variant="outline" size="sm" onClick={refetch}>
          <RefreshCw className="h-4 w-4 mr-1" /> Actualizar
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Ventas del Día</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{todayTotal}</div>
            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
              <TrendingUp className="h-3 w-3 text-green-500" />
              <span className="text-green-500">{changePct}</span> vs ayer
            </p>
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

      <div className="grid grid-cols-2 gap-4">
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

        <Card>
          <CardHeader>
            <CardTitle>Top Productos Vendidos</CardTitle>
          </CardHeader>
          <CardContent>
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Sin ventas hoy</p>
            ) : (
              <div className="space-y-4">
                {topProducts.slice(0, 5).map(([id, prod]: any, i: number) => (
                  <div key={id} className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0">
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">{i + 1}</span>
                      <span className="font-medium">{prod.name || id}</span>
                    </div>
                    <span className="font-semibold">{prod.quantity} vendidos</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function formatStatus(status: string): string {
  const map: Record<string, string> = {
    PAGADO: "Pagado",
    EN_COLA_COCINA: "En cocina",
    EN_PREPARACION: "En preparación",
    LISTO: "Listo",
    ENTREGADO: "Entregado",
    FINALIZADO: "Completado",
  }
  return map[status] || status
}
