"use client";

import { useState, useEffect } from "react";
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
import { fetchTables } from "@/lib/api";
import type { Database } from "@/lib/database.types";

type TableRow = Database["public"]["Tables"]["tables"]["Row"] & {
  zones?: { name: string } | null;
};
type TableStatus = "libre" | "ocupada" | "reservada" | "cobro";

interface MesaView {
  id: string;
  number: number;
  capacity: number;
  status: TableStatus;
  time?: string;
  waiter?: string;
  zone: string;
}

const zones = ["Salón Principal", "Terraza", "Barra"];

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

function toMesaView(t: TableRow): MesaView {
  const status = t.status as TableStatus;
  let time: string | undefined;
  if (t.session_started_at) {
    const elapsed = Math.floor(
      (Date.now() - new Date(t.session_started_at).getTime()) / 60000
    );
    time = `${elapsed}m`;
  }
  return {
    id: t.id,
    number: t.number,
    capacity: t.capacity,
    status,
    time,
    waiter: t.current_waiter ?? undefined,
    zone: t.zones?.name ?? "",
  };
}

export default function TablesPage() {
  const [selectedZone, setSelectedZone] = useState("Salón Principal");
  const [tables, setTables] = useState<MesaView[]>([]);
  const [selectedTable, setSelectedTable] = useState<MesaView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTables()
      .then((data) => {
        const mapped = data.map(toMesaView);
        setTables(mapped);
        setSelectedTable(mapped[3] ?? null);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredTables =
    selectedZone === "Todas"
      ? tables
      : tables.filter((t) => t.zone === selectedZone);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        Cargando...
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      <div className="flex-1 p-6 overflow-auto">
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
                    : "bg-card text-foreground border border-border hover:bg-accent"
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

        <div className="grid grid-cols-6 gap-4">
          {filteredTables.map((table) => {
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
                  "hover:shadow-md"
                )}
              >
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

                <div className="flex-1 flex items-center justify-center">
                  <span className="text-4xl font-bold">{table.number}</span>
                </div>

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
                    statusConfig[selectedTable.status].textColor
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
