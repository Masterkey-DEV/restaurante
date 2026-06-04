import type { Database } from "./database.types";

export type Tables = Database["public"]["Tables"];
export type Enums = Database["public"]["Enums"];

export type Category = Tables["categories"]["Row"];
export type Product = Tables["products"]["Row"];
export type Zone = Tables["zones"]["Row"];
export type Table = Tables["tables"]["Row"];
export type Staff = Tables["staff"]["Row"];
export type Order = Tables["orders"]["Row"];
export type OrderItem = Tables["order_items"]["Row"];
export type Payment = Tables["payments"]["Row"];
export type InventoryItem = Tables["inventory_items"]["Row"];
export type InventoryTransaction = Tables["inventory_transactions"]["Row"];
export type CashDrawer = Tables["cash_drawer"]["Row"];
export type DailyReport = Tables["daily_reports"]["Row"];

export type OrderStatus = "pendiente" | "preparacion" | "listo" | "pagado" | "cancelado";
export type TableStatus = "libre" | "ocupada" | "reservada" | "cobro";
export type OrderType = "mesa" | "para_llevar";
export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia" | "otro";
export type TransactionType = "entrada" | "salida" | "ajuste";
