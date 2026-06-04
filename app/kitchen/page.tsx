"use client";

import { useState, useEffect } from "react";
import {
  Clock,
  User,
  UtensilsCrossed,
  Package,
  Play,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fetchOrders, updateOrderStatus, updateOrderItemCompleted } from "@/lib/api";
import type { Database } from "@/lib/database.types";

type OrderStatus = "pendiente" | "preparacion" | "listo";

interface OrdenView {
  id: string;
  orderNumber: string;
  tableNumber?: number;
  type: "mesa" | "para_llevar";
  waiter: string;
  time: string;
  rawTime: number;
  status: OrderStatus;
  items: {
    id: string;
    name: string;
    quantity: number;
    notes?: string;
    completed?: boolean;
  }[];
}

const statusTabs = [
  { key: "pendiente", label: "Pendientes", icon: Clock },
  { key: "preparacion", label: "En preparación", icon: UtensilsCrossed },
  { key: "listo", label: "Listos", icon: Package },
];

type OrderJoined = Database["public"]["Tables"]["orders"]["Row"] & {
  order_items: Database["public"]["Tables"]["order_items"]["Row"][];
  tables?: { number: number } | null;
};

function toOrdenView(order: OrderJoined): OrdenView {
  const createdAt = new Date(order.created_at).getTime();
  const elapsed = Math.floor((Date.now() - createdAt) / 1000);
  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  return {
    id: order.id,
    orderNumber: order.order_number,
    tableNumber: order.tables?.number,
    type: order.type as "mesa" | "para_llevar",
    waiter: order.waiter_name ?? "",
    time: `${mm}:${ss}`,
    rawTime: elapsed,
    status: order.status as OrderStatus,
    items: order.order_items.map((item) => ({
      id: item.id,
      name: item.product_name,
      quantity: item.quantity,
      notes: item.notes ?? undefined,
      completed: item.completed,
    })),
  };
}

export default function KitchenPage() {
  const [orders, setOrders] = useState<OrdenView[]>([]);
  const [selectedTab, setSelectedTab] = useState<OrderStatus | "all">("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOrders({ status: "pendiente,preparacion,listo" })
      .then((data) => setOrders((data as unknown as OrderJoined[]).map(toOrdenView)))
      .finally(() => setLoading(false));
  }, []);

  const handleStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    const prev = orders;
    setOrders(
      orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    const { error } = await updateOrderStatus(orderId, newStatus) as any;
    if (error) {
      setOrders(prev);
    }
  };

  const handleItemToggle = async (orderId: string, itemId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    const item = order.items.find((i) => i.id === itemId);
    if (!item) return;
    const newCompleted = !item.completed;
    const prev = orders;
    setOrders(
      orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              items: o.items.map((i) =>
                i.id === itemId ? { ...i, completed: newCompleted } : i
              ),
            }
          : o
      )
    );
    const { error } = await updateOrderItemCompleted(itemId, newCompleted) as any;
    if (error) {
      setOrders(prev);
    }
  };

  const filteredOrders =
    selectedTab === "all"
      ? orders
      : orders.filter((order) => order.status === selectedTab);

  const getOrdersByStatus = (status: OrderStatus) =>
    orders.filter((o) => o.status === status);

  const getStatusColor = (status: OrderStatus) => {
    switch (status) {
      case "pendiente":
        return "border-l-[#f97316] bg-[#fff7ed]";
      case "preparacion":
        return "border-l-primary bg-card";
      case "listo":
        return "border-l-primary bg-[#f0fdf4]";
    }
  };

  const getTimeColor = (status: OrderStatus) => {
    switch (status) {
      case "pendiente":
        return "bg-[#f97316] text-white";
      case "preparacion":
        return "bg-muted text-muted-foreground";
      case "listo":
        return "bg-primary/10 text-primary";
    }
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        Cargando...
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2">
          {statusTabs.map((tab) => {
            const Icon = tab.icon;
            const count = getOrdersByStatus(tab.key as OrderStatus).length;
            const isActive = selectedTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setSelectedTab(tab.key as OrderStatus)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-foreground border border-border hover:bg-accent"
                )}
              >
                {tab.key === "pendiente" && (
                  <span className="w-2 h-2 rounded-full bg-current" />
                )}
                {tab.key !== "pendiente" && <Icon className="h-4 w-4" />}
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <Button variant="outline" size="icon">
          <SlidersHorizontal className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {filteredOrders.map((order) => (
          <div
            key={order.id}
            className={cn(
              "rounded-lg border-l-4 border p-4",
              getStatusColor(order.status)
            )}
          >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3
                  className={cn(
                    "text-2xl font-bold",
                    order.status === "pendiente"
                      ? "text-[#f97316]"
                      : "text-primary"
                  )}
                >
                  {order.orderNumber}
                </h3>
                <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                  {order.tableNumber ? (
                    <>
                      <UtensilsCrossed className="h-3 w-3" />
                      <span>Mesa {order.tableNumber}</span>
                    </>
                  ) : (
                    <>
                      <Package className="h-3 w-3" />
                      <span>Para llevar</span>
                    </>
                  )}
                  <span className="mx-1">•</span>
                  <User className="h-3 w-3" />
                  <span>{order.waiter}</span>
                </div>
              </div>
              <span
                className={cn(
                  "px-2 py-1 rounded text-xs font-medium flex items-center gap-1",
                  getTimeColor(order.status)
                )}
              >
                <Clock className="h-3 w-3" />
                {order.time}
              </span>
            </div>

            <div className="space-y-3 mb-4">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "flex items-start gap-3 cursor-pointer",
                    item.completed && "opacity-50"
                  )}
                  onClick={() => handleItemToggle(order.id, item.id)}
                >
                  <span
                    className={cn(
                      "flex-shrink-0 w-6 h-6 rounded flex items-center justify-center text-xs font-medium",
                      item.completed
                        ? "bg-muted text-muted-foreground"
                        : "bg-primary/10 text-primary"
                    )}
                  >
                    {item.quantity}x
                  </span>
                  <div className="flex-1">
                    <p
                      className={cn(
                        "font-medium text-sm",
                        item.completed && "line-through"
                      )}
                    >
                      {item.name}
                    </p>
                    {item.notes && (
                      <p className="text-xs text-[#f97316] whitespace-pre-line">
                        {item.notes}
                      </p>
                    )}
                  </div>
                  {item.completed && (
                    <Check className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              ))}
            </div>

            {order.status === "pendiente" && (
              <Button
                className="w-full bg-primary hover:bg-primary/90"
                onClick={() => handleStatusChange(order.id, "preparacion")}
              >
                <Play className="h-4 w-4 mr-2" />
                Iniciar preparación
              </Button>
            )}
            {order.status === "preparacion" && (
              <Button
                className="w-full bg-primary hover:bg-primary/90"
                onClick={() => handleStatusChange(order.id, "listo")}
              >
                <Check className="h-4 w-4 mr-2" />
                Marcar como Listo
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
