"use client";

import { useState, useEffect } from "react";
import {
  Plus,
  AlertTriangle,
  Pencil,
  TrendingUp,
  ClipboardList,
  CheckCircle,
  Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fetchInventory, fetchTodayOrders, fetchCashDrawer } from "@/lib/api";
import type { Database } from "@/lib/database.types";

type InventoryRow = Database["public"]["Tables"]["inventory_items"]["Row"];

interface ArticuloView {
  id: string;
  name: string;
  category: string;
  stock: string;
  icon: string;
  isLowStock: boolean;
  isMediumStock: boolean;
}

interface TopProductView {
  rank: number;
  name: string;
  quantity: number;
}

function toArticuloView(item: InventoryRow): ArticuloView {
  const numericStock = Number(item.stock);
  const isLow = numericStock <= Number(item.low_stock_threshold);
  const isMedium =
    !isLow && numericStock <= Number(item.medium_stock_threshold);
  const stockStr = Number.isInteger(numericStock)
    ? `${numericStock} ${item.unit}`
    : `${numericStock.toFixed(2)} ${item.unit}`;
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    stock: stockStr,
    icon: item.icon,
    isLowStock: isLow,
    isMediumStock: isMedium,
  };
}

export default function InventoryPage() {
  const [items, setItems] = useState<ArticuloView[]>([]);
  const [todaySales, setTodaySales] = useState("$0.00");
  const [totalOrders, setTotalOrders] = useState(0);
  const [cashDrawer, setCashDrawer] = useState<{
    expected: number;
    counted: number;
    balanced: boolean;
  } | null>(null);
  const [topProducts, setTopProducts] = useState<TopProductView[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetchInventory(), fetchTodayOrders(), fetchCashDrawer()])
      .then(([inv, orders, drawer]) => {
        setItems(inv.map(toArticuloView));

        const totalSalesVal = orders.reduce(
          (sum, o) => sum + Number(o.total),
          0
        );
        setTodaySales(`$${totalSalesVal.toFixed(2)}`);
        setTotalOrders(orders.length);

        if (drawer) {
          setCashDrawer({
            expected: Number(drawer.expected_amount),
            counted: Number(drawer.counted_amount),
            balanced:
              Number(drawer.expected_amount) === Number(drawer.counted_amount),
          });
        }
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
    <div className="p-6">
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-7">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Alertas de Inventario</h2>
            <Button className="bg-primary hover:bg-primary/90">
              <Plus className="h-4 w-4 mr-2" />
              Agregar Stock
            </Button>
          </div>

          <div className="bg-card rounded-lg border">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    Artículo
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    Categoría
                  </th>
                  <th className="text-center p-4 font-medium text-muted-foreground">
                    Stock
                  </th>
                  <th className="text-center p-4 font-medium text-muted-foreground">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center text-xl">
                          {item.icon}
                        </div>
                        <span className="font-medium">{item.name}</span>
                      </div>
                    </td>
                    <td className="p-4 text-muted-foreground">
                      {item.category}
                    </td>
                    <td className="p-4 text-center">
                      <span
                        className={cn(
                          "px-3 py-1 rounded text-sm font-medium",
                          item.isLowStock
                            ? "bg-red-100 text-red-600"
                            : item.isMediumStock
                              ? "bg-orange-100 text-orange-600"
                              : "text-foreground"
                        )}
                      >
                        {item.isLowStock && (
                          <AlertTriangle className="h-3 w-3 inline mr-1" />
                        )}
                        {item.stock}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <Button variant="ghost" size="icon">
                        {item.isLowStock || item.isMediumStock ? (
                          <Plus className="h-4 w-4 text-primary" />
                        ) : (
                          <Pencil className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-span-5 space-y-4">
          <h2 className="text-xl font-bold">Resumen Diario</h2>

          <div className="bg-primary text-primary-foreground rounded-lg p-6 relative overflow-hidden">
            <div className="absolute top-4 right-4 opacity-20">
              <TrendingUp className="h-16 w-16" />
            </div>
            <p className="text-sm text-primary-foreground/80 uppercase tracking-wide mb-1">
              VENTAS DE HOY
            </p>
            <p className="text-4xl font-bold mb-2">{todaySales}</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-card rounded-lg border p-4 text-center">
              <ClipboardList className="h-6 w-6 mx-auto mb-2 text-muted-foreground" />
              <p className="text-3xl font-bold">{totalOrders}</p>
              <p className="text-sm text-muted-foreground">Órdenes Totales</p>
            </div>

            <div className="bg-card rounded-lg border p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">Arqueo</span>
                <div className="w-6 h-6 bg-muted rounded flex items-center justify-center">
                  <ClipboardList className="h-4 w-4" />
                </div>
              </div>
              {cashDrawer ? (
                <>
                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Esperado</span>
                      <span className="font-medium">
                        ${cashDrawer.expected.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Contado</span>
                      <span className="font-medium">
                        ${cashDrawer.counted.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <div
                    className={cn(
                      "mt-3 rounded px-3 py-1 text-sm font-medium flex items-center justify-center gap-1",
                      cashDrawer.balanced
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    )}
                  >
                    <CheckCircle className="h-4 w-4" />
                    {cashDrawer.balanced ? "Balanceado" : "Desbalanceado"}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground mt-2">
                  Sin registro hoy
                </p>
              )}
            </div>
          </div>

          <div className="bg-card rounded-lg border p-4">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="h-5 w-5 text-primary" />
              <h3 className="font-bold">Top Productos</h3>
            </div>
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Sin datos de ventas hoy
              </p>
            ) : (
              <div className="space-y-3">
                {topProducts.map((product) => (
                  <div
                    key={product.rank}
                    className="flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground w-4">
                        {product.rank}
                      </span>
                      <span className="font-medium">{product.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-primary">
                        {product.quantity}
                      </span>
                      <span className="text-muted-foreground text-sm ml-1">
                        cant
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
