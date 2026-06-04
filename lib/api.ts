import { insforge } from "./insforge";
import type { Database } from "./database.types";

type ProductRow = Database["public"]["Tables"]["products"]["Row"] & {
  categories?: { name: string } | null;
};
type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderItemRow = Database["public"]["Tables"]["order_items"]["Row"];

export async function fetchTables() {
  const { data, error } = await insforge.database
    .from("tables")
    .select("*, zones(name)")
    .order("number");
  if (error) throw error;
  return data;
}

export async function updateTableStatus(
  id: string,
  status: string,
  waiter?: string
) {
  const { data, error } = await insforge.database
    .from("tables")
    .update({
      status,
      current_waiter: waiter ?? null,
      session_started_at:
        status === "ocupada" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchCategories() {
  const { data, error } = await insforge.database
    .from("categories")
    .select("*")
    .order("name");
  if (error) throw error;
  return data;
}

export async function fetchProducts() {
  const { data, error } = await insforge.database
    .from("products")
    .select("*, categories(name)")
    .eq("active", true)
    .order("name");
  if (error) throw error;
  return data as unknown as ProductRow[];
}

export async function fetchStaff() {
  const { data, error } = await insforge.database
    .from("staff")
    .select("*")
    .eq("active", true);
  if (error) throw error;
  return data;
}

export async function fetchOrders(options?: {
  status?: string;
  limit?: number;
}) {
  let query = insforge.database
    .from("orders")
    .select("*, order_items(*), tables(number)")
    .order("created_at", { ascending: false });

  if (options?.status) {
    query = query.in("status", options.status.split(","));
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data as unknown as (OrderRow & { order_items: OrderItemRow[]; tables?: { number: number } | null })[];
}

export async function updateOrderStatus(id: string, status: string) {
  const { data, error } = await insforge.database
    .from("orders")
    .update({ status })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateOrderItemCompleted(
  id: string,
  completed: boolean
) {
  const { data, error } = await insforge.database
    .from("order_items")
    .update({ completed })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function createOrder(order: {
  order_number: string;
  table_id?: string | null;
  type: string;
  waiter_id?: string | null;
  waiter_name?: string | null;
  items: { product_id: string; product_name: string; quantity: number; unit_price: number; notes?: string }[];
}) {
  const subtotal = order.items.reduce(
    (sum, item) => sum + item.unit_price * item.quantity,
    0
  );
  const iva = subtotal * 0.12;
  const total = subtotal + iva;

  const { data: orderData, error: orderError } = await insforge.database
    .from("orders")
    .insert([
      {
        order_number: order.order_number,
        table_id: order.table_id,
        type: order.type,
        waiter_id: order.waiter_id,
        waiter_name: order.waiter_name,
        status: "pendiente",
        subtotal,
        iva,
        total,
      },
    ])
    .select()
    .single();
  if (orderError) throw orderError;

  const itemsWithOrderId = order.items.map((item) => ({
    order_id: orderData.id,
    product_id: item.product_id,
    product_name: item.product_name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    notes: item.notes ?? null,
  }));

  const { error: itemsError } = await insforge.database
    .from("order_items")
    .insert(itemsWithOrderId);
  if (itemsError) throw itemsError;

  return orderData;
}

export async function fetchInventory() {
  const { data, error } = await insforge.database
    .from("inventory_items")
    .select("*")
    .order("name");
  if (error) throw error;
  return data;
}

export async function fetchTodayOrders() {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await insforge.database
    .from("orders")
    .select("id, order_number, total, status, created_at")
    .gte("created_at", today)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  return data;
}

export async function fetchDailyReport() {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await insforge.database
    .from("daily_reports")
    .select("*")
    .eq("date", today)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchCashDrawer() {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await insforge.database
    .from("cash_drawer")
    .select("*")
    .eq("date", today)
    .maybeSingle();
  if (error) throw error;
  return data;
}
