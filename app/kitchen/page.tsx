"use client";

import { useState } from "react";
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

type OrderStatus = "pendiente" | "preparacion" | "listo";

interface OrdenCocina {
  id: number;
  orderNumber: string;
  tableNumber?: number;
  type: "mesa" | "para_llevar";
  waiter: string;
  time: string;
  status: OrderStatus;
  items: {
    name: string;
    quantity: number;
    notes?: string;
    completed?: boolean;
  }[];
}

const initialOrders: OrdenCocina[] = [
  {
    id: 1,
    orderNumber: "#104",
    tableNumber: 12,
    type: "mesa",
    waiter: "Carlos",
    time: "25:14",
    status: "pendiente",
    items: [
      {
        name: "Hamburguesa Doble",
        quantity: 2,
        notes: "Sin cebolla\n+ Extra Bacon",
      },
      { name: "Papas Fritas Grandes", quantity: 1, completed: true },
    ],
  },
  {
    id: 2,
    orderNumber: "#105",
    type: "para_llevar",
    waiter: "Ana",
    time: "04:30",
    status: "pendiente",
    items: [
      { name: "Pizza Margarita", quantity: 1 },
      { name: "Ensalada César", quantity: 1, notes: "Aderezo aparte" },
    ],
  },
  {
    id: 3,
    orderNumber: "#102",
    tableNumber: 4,
    type: "mesa",
    waiter: "Luis",
    time: "12:45",
    status: "preparacion",
    items: [
      { name: "Tacos al Pastor", quantity: 3 },
      { name: "Guacamole", quantity: 1 },
    ],
  },
];

const statusTabs = [
  { key: "pendiente", label: "Pendientes", icon: Clock, count: 3 },
  {
    key: "preparacion",
    label: "En preparación",
    icon: UtensilsCrossed,
    count: 1,
  },
  { key: "listo", label: "Listos", icon: Package, count: 0 },
];

export default function KitchenPage() {
  const [orders, setOrders] = useState<OrdenCocina[]>(initialOrders);
  const [selectedTab, setSelectedTab] = useState<OrderStatus | "all">("all");

  const filteredOrders =
    selectedTab === "all"
      ? orders
      : orders.filter((order) => order.status === selectedTab);

  const getOrdersByStatus = (status: OrderStatus) =>
    orders.filter((o) => o.status === status);

  const startPreparation = (orderId: number) => {
    setOrders(
      orders.map((order) =>
        order.id === orderId
          ? { ...order, status: "preparacion" as OrderStatus }
          : order,
      ),
    );
  };

  const markAsReady = (orderId: number) => {
    setOrders(
      orders.map((order) =>
        order.id === orderId
          ? { ...order, status: "listo" as OrderStatus }
          : order,
      ),
    );
  };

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

  return (
    <div className="p-6">
      {/* Pestañas de Estado */}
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
                    : "bg-card text-foreground border border-border hover:bg-accent",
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

      {/* Cuadrícula de Órdenes */}
      <div className="grid grid-cols-3 gap-4">
        {filteredOrders.map((order) => (
          <div
            key={order.id}
            className={cn(
              "rounded-lg border-l-4 border p-4",
              getStatusColor(order.status),
            )}
          >
            {/* Encabezado de Orden */}
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3
                  className={cn(
                    "text-2xl font-bold",
                    order.status === "pendiente"
                      ? "text-[#f97316]"
                      : order.status === "preparacion"
                        ? "text-primary"
                        : "text-primary",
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
                  getTimeColor(order.status),
                )}
              >
                <Clock className="h-3 w-3" />
                {order.time}
              </span>
            </div>

            {/* Artículos de la Orden */}
            <div className="space-y-3 mb-4">
              {order.items.map((item, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "flex items-start gap-3",
                    item.completed && "opacity-50",
                  )}
                >
                  <span
                    className={cn(
                      "flex-shrink-0 w-6 h-6 rounded flex items-center justify-center text-xs font-medium",
                      item.completed
                        ? "bg-muted text-muted-foreground"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {item.quantity}x
                  </span>
                  <div className="flex-1">
                    <p
                      className={cn(
                        "font-medium text-sm",
                        item.completed && "line-through",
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

            {/* Botón de Acción */}
            {order.status === "pendiente" && (
              <Button
                className="w-full bg-primary hover:bg-primary/90"
                onClick={() => startPreparation(order.id)}
              >
                <Play className="h-4 w-4 mr-2" />
                Iniciar preparación
              </Button>
            )}
            {order.status === "preparacion" && (
              <Button
                className="w-full bg-primary hover:bg-primary/90"
                onClick={() => markAsReady(order.id)}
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
