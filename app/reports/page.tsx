"use client";

import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingCart,
  Users,
  Clock,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const stats = [
  {
    title: "Ventas del Día",
    value: "$4,250.00",
    change: "+12%",
    trend: "up",
    icon: DollarSign,
  },
  {
    title: "Órdenes",
    value: "142",
    change: "+8%",
    trend: "up",
    icon: ShoppingCart,
  },
  {
    title: "Clientes",
    value: "89",
    change: "+5%",
    trend: "up",
    icon: Users,
  },
  {
    title: "Tiempo Promedio",
    value: "18 min",
    change: "-2 min",
    trend: "up",
    icon: Clock,
  },
];

const recentOrders = [
  { id: "#104", table: "Mesa 12", total: "$45.00", status: "En preparación" },
  { id: "#103", table: "Mesa 5", total: "$32.50", status: "Completado" },
  { id: "#102", table: "Mesa 4", total: "$38.64", status: "Completado" },
  { id: "#101", table: "Para llevar", total: "$22.00", status: "Completado" },
  { id: "#100", table: "Mesa 8", total: "$67.80", status: "Completado" },
];

export default function ReportsPage() {
  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Reportes del Día</h1>

      {/* Cuadrícula de Estadísticas */}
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

      {/* Órdenes Recientes */}
      <Card>
        <CardHeader>
          <CardTitle>Órdenes Recientes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
              >
                <div className="flex items-center gap-4">
                  <span className="font-bold text-primary">{order.id}</span>
                  <span className="text-muted-foreground">{order.table}</span>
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
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
