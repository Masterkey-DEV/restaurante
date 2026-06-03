"use client";

import { useState } from "react";
import {
  Users,
  Clock,
  Check,
  ArrowLeftRight,
  ArrowUpDown,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import Link from "next/link";

type TableStatus = "libre" | "ocupada" | "reservada" | "cobro";

interface Mesa {
  id: number;
  number: number;
  capacity: number;
  status: TableStatus;
  time?: string;
  waiter?: string;
}

const zones = ["Salón Principal", "Terraza", "Barra"];

const initialTables: Mesa[] = [
  { id: 1, number: 1, capacity: 4, status: "libre" },
  {
    id: 2,
    number: 2,
    capacity: 2,
    status: "ocupada",
    time: "45m",
    waiter: "JP",
  },
  { id: 3, number: 3, capacity: 6, status: "reservada", time: "20:30" },
  { id: 4, number: 4, capacity: 2, status: "libre" },
  { id: 5, number: 5, capacity: 4, status: "cobro", waiter: "MR" },
  { id: 6, number: 6, capacity: 4, status: "libre" },
  { id: 7, number: 7, capacity: 4, status: "libre" },
  { id: 8, number: 8, capacity: 4, status: "libre" },
  { id: 9, number: 9, capacity: 4, status: "ocupada" },
];

const statusConfig: Record<
  TableStatus,
  { label: string; bgColor: string; textColor: string; dotColor: string }
> = {
  libre: {
    label: "Libre",
    bgColor: "bg-card",
    textColor: "text-foreground",
    dotColor: "bg-gray-300",
  },
  ocupada: {
    label: "Ocupada",
    bgColor: "bg-[#fce4d6]",
    textColor: "text-[#c75a00]",
    dotColor: "bg-[#fca574]",
  },
  reservada: {
    label: "Reservada",
    bgColor: "bg-[#b8860b]",
    textColor: "text-white",
    dotColor: "bg-[#b8860b]",
  },
  cobro: {
    label: "Cobro",
    bgColor: "bg-[#3b82f6]",
    textColor: "text-white",
    dotColor: "bg-[#3b82f6]",
  },
};

export default function TablesPage() {
  const [selectedZone, setSelectedZone] = useState("Salón Principal");
  const [tables] = useState<Mesa[]>(initialTables);
  const [selectedTable, setSelectedTable] = useState<Mesa | null>(tables[3]);

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      {/* Contenido Principal */}
      <div className="flex-1 p-6 overflow-auto">
        {/* Pestañas de Zonas y Leyenda */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex gap-2">
            {zones.map((zone) => (
              <button
                key={zone}
                onClick={() => setSelectedZone(zone)}
                className={cn(
                  "px-4 py-2 rounded-full text-sm font-medium transition-colors",
                  selectedZone === zone
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-foreground border border-border hover:bg-accent",
                )}
              >
                {zone}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-6">
            {Object.entries(statusConfig).map(([key, config]) => (
              <div key={key} className="flex items-center gap-2">
                <span className={cn("w-3 h-3 rounded-full", config.dotColor)} />
                <span className="text-sm text-muted-foreground">
                  {config.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Cuadrícula de Mesas */}
        <div className="grid grid-cols-6 gap-4">
          {tables.map((table) => {
            const config = statusConfig[table.status];
            const isSelected = selectedTable?.id === table.id;
            return (
              <button
                key={table.id}
                onClick={() => setSelectedTable(table)}
                className={cn(
                  "relative p-4 rounded-lg border-2 transition-all min-h-[120px] flex flex-col",
                  config.bgColor,
                  config.textColor,
                  isSelected
                    ? "border-primary ring-2 ring-primary/20"
                    : "border-transparent",
                  "hover:shadow-md",
                )}
              >
                {/* Capacidad */}
                <div className="flex items-center justify-between text-xs opacity-80">
                  <div className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {table.capacity}
                  </div>
                  {table.waiter && (
                    <span className="bg-primary text-primary-foreground px-1.5 py-0.5 rounded text-[10px] font-medium">
                      {table.waiter}
                    </span>
                  )}
                </div>

                {/* Número de Mesa */}
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-4xl font-bold">{table.number}</span>
                </div>

                {/* Status/Time */}
                <div className="text-xs text-center">
                  {table.time ? (
                    <div className="flex items-center justify-center gap-1">
                      <Clock className="h-3 w-3" />
                      {table.time}
                    </div>
                  ) : table.status === "libre" ? (
                    "Libre"
                  ) : table.status === "cobro" ? (
                    <div className="flex items-center justify-center gap-1">
                      <span>💳</span> Cobro
                    </div>
                  ) : null}
                </div>

                {/* Indicador de Selección */}
                {isSelected && (
                  <div className="absolute -top-2 -right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center">
                    <Check className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra Lateral Derecha */}
      <div className="w-80 border-l border-border bg-card p-6 flex flex-col">
        {selectedTable ? (
          <>
            <div className="mb-6">
              <h2 className="text-2xl font-bold">
                Mesa {selectedTable.number}
              </h2>
              <div className="flex items-center gap-3 mt-2">
                <span
                  className={cn(
                    "px-3 py-1 rounded text-sm font-medium",
                    statusConfig[selectedTable.status].bgColor,
                    statusConfig[selectedTable.status].textColor,
                  )}
                >
                  {statusConfig[selectedTable.status].label}
                </span>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  <span>Capacidad: {selectedTable.capacity}</span>
                </div>
              </div>
            </div>

            <Link href={`/sales?table=${selectedTable.number}`}>
              <Button className="w-full mb-6 bg-primary hover:bg-primary/90">
                <Plus className="h-4 w-4 mr-2" />
                Abrir Mesa
              </Button>
            </Link>

            <div className="relative mb-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">
                  Acciones Rápidas
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start">
                <ArrowUpDown className="h-4 w-4 mr-3" />
                Unir mesas
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <ArrowLeftRight className="h-4 w-4 mr-3" />
                Cambiar mesa
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <ArrowLeftRight className="h-4 w-4 mr-3" />
                Transferir pedido
              </Button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-center">
            Seleccione una mesa ocupada para ver el detalle de la cuenta.
          </div>
        )}

        {!selectedTable && (
          <div className="mt-auto text-center text-sm text-muted-foreground">
            Seleccione una mesa ocupada para ver el detalle de la cuenta.
          </div>
        )}
      </div>
    </div>
  );
}
