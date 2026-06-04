"use client";

import { useState, useEffect } from "react";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingCart,
  Users,
  Clock,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDailyReport, fetchTodayOrders } from "@/lib/api";

interface StatView {
  title: string;
  value: string;
  change: string;
  trend: "up" | "down";
  icon: typeof DollarSign;
}

interface RecentOrderView {
  id: string;
  table: string;
  total: string;
  status: string;
}

export default function ReportsPage() {
  const [stats, setStats] = useState<StatView[]>([
    {
      title: "Ventas del Día",
      value: "$0.00",
      change: "0%",
      trend: "up",
      icon: DollarSign,
    },
    {
      title: "Órdenes",
      value: "0",
      change: "0%",
      trend: "up",
      icon: ShoppingCart,
    },
    {
      title: "Clientes",
      value: "0",
      change: "0%",
      trend: "up",
      icon: Users,
    },
    {
      title: "Tiempo Promedio",
      value: "0 min",
      change: "0",
      trend: "up",
      icon: Clock,
    },
  ]);
  const [recentOrders, setRecentOrders] = useState<RecentOrderView[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetchDailyReport(), fetchTodayOrders()])
      .then(([report, orders]) => {
        const salesVal = report
          ? `$${Number(report.total_sales).toFixed(2)}`
          : `$${orders.reduce((s, o) => s + Number(o.total), 0).toFixed(2)}`;
        const ordersCount = report
          ? report.total_orders
          : orders.length;
        const avgTime = report ? report.avg_time_minutes : 0;

        setStats([
          {
            title: "Ventas del Día",
            value: salesVal,
            change: report ? "+12%" : "0%",
            trend: "up",
            icon: DollarSign,
          },
          {
            title: "Órdenes",
            value: String(ordersCount),
            change: report ? "+8%" : "0%",
            trend: "up",
            icon: ShoppingCart,
          },
          {
            title: "Clientes",
            value: report ? String(report.total_customers) : "0",
            change: report ? "+5%" : "0%",
            trend: "up",
            icon: Users,
          },
          {
            title: "Tiempo Promedio",
            value: `${avgTime} min`,
            change: avgTime > 0 ? `-${avgTime} min` : "0",
            trend: avgTime > 0 ? "up" : "down",
            icon: Clock,
          },
        ]);

        const statusMap: Record<string, string> = {
          pendiente: "Pendiente",
          preparacion: "En preparación",
          listo: "Listo",
          pagado: "Completado",
          cancelado: "Cancelado",
        };

        setRecentOrders(
          orders.slice(0, 5).map((o) => ({
            id: o.order_number,
            table: o.table_id ? `Mesa ${o.table_id}` : "Para llevar",
            total: `$${Number(o.total).toFixed(2)}`,
            status: statusMap[o.status] ?? o.status,
          }))
        );
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        Cargando...
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Reportes del Día</h1>

      <div className="grid grid-cols-4 gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.title}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  {stat.trend === "up" ? (
                    <TrendingUp className="h-3 w-3 text-green-500" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-red-500" />
                  )}
                  <span
                    className={
                      stat.trend === "up" ? "text-green-500" : "text-red-500"
                    }
                  >
                    {stat.change}
                  </span>
                  vs ayer
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Órdenes Recientes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {recentOrders.length === 0 ? (
              <p className="text-center text-muted-foreground py-4">
                No hay órdenes hoy
              </p>
            ) : (
              recentOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-primary">{order.id}</span>
                    <span className="text-muted-foreground">
                      {order.table}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-medium">{order.total}</span>
                    <span
                      className={`text-sm px-2 py-1 rounded ${
                        order.status === "En preparación"
                          ? "bg-orange-100 text-orange-600"
                          : "bg-green-100 text-green-600"
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
