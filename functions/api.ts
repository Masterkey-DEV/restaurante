import { createClient } from 'npm:@insforge/sdk@latest';

// ============================================================
// Environment & Configuration
// ============================================================
const BASE_URL = Deno.env.get('INSFORGE_BASE_URL') || 'https://n89dh6y6.us-east.insforge.app';
const ANON_KEY = Deno.env.get('ANON_KEY') || '';
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

type UserRole = 'gerente' | 'cajero' | 'cocinero';
type AuthUser = { id: string; email: string; role: UserRole };

// ============================================================
// Helpers
// ============================================================
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });

const error = (message: string, status = 400) => json({ error: message }, status);

function getToken(req: Request): string | null {
  const auth = req.headers.get('Authorization');
  return auth?.startsWith('Bearer ') ? auth.slice(7) : null;
}

function getRoute(req: Request): { path: string[]; method: string } {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/?(?:api\/?)?/, '').split('/').filter(Boolean);
  return { path, method: req.method };
}

// ============================================================
// Middleware: Authenticate
// ============================================================
async function authenticate(req: Request): Promise<{ client: ReturnType<typeof createClient>; user: AuthUser } | Response> {
  const token = getToken(req);
  if (!token) return error('Token requerido', 401);

  const client = createClient({ baseUrl: BASE_URL, edgeFunctionToken: token });
  const { data, error: authError } = await client.auth.getCurrentUser();
  if (authError || !data?.user) return error('No autorizado', 401);

  const raw = data.user as any;
  const user: AuthUser = {
    id: raw?.id || '',
    email: raw?.email || '',
    role: raw?.profile?.role || raw?.user_metadata?.role || 'cajero',
  };
  return { client, user };
}

function requireRole(user: AuthUser, roles: UserRole[]): Response | null {
  if (!roles.includes(user.role)) return error('Acceso denegado: rol insuficiente', 403);
  return null;
}

// ============================================================
// Pagination helper
// ============================================================
function paginate(page = 1, pageSize = 20) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return { from, to, page, pageSize };
}

// ============================================================
// ROUTER
// ============================================================
export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const { path, method } = getRoute(req);
  const resource = path[0];

  try {
    if (!resource) {
      const token = getToken(req);
      if (!token) return json({ name: 'Restaurante API', version: '1.0.0' });
      const auth = await authenticate(req);
      if (auth instanceof Response) return auth;
      return json({ user: auth.user, name: 'Restaurante API', version: '1.0.0' });
    }

    switch (resource) {
      // ---- AUTH ----
      case 'auth': return handleAuth(req, method, path.slice(1));
      // ---- CATEGORIES ----
      case 'categories': return handleCategories(req, method, path.slice(1));
      // ---- PRODUCTS ----
      case 'products': return handleProducts(req, method, path.slice(1));
      // ---- TABLES ----
      case 'tables': return handleTables(req, method, path.slice(1));
      // ---- CASH REGISTER ----
      case 'cash-register': return handleCashRegister(req, method, path.slice(1));
      // ---- ORDERS ----
      case 'orders': return handleOrders(req, method, path.slice(1));
      // ---- KITCHEN ----
      case 'kitchen': return handleKitchen(req, method, path.slice(1));
      // ---- PAYMENTS ----
      case 'payments': return handlePayments(req, method, path.slice(1));
      // ---- INVOICES ----
      case 'invoices': return handleInvoices(req, method, path.slice(1));
      // ---- INVENTORY ----
      case 'inventory': return handleInventory(req, method, path.slice(1));
      // ---- SUPPLIERS ----
      case 'suppliers': return handleSuppliers(req, method, path.slice(1));
      // ---- REPORTS ----
      case 'reports': return handleReports(req, method, path.slice(1));
      // ---- NOTIFICATIONS ----
      case 'notifications': return handleNotifications(req, method, path.slice(1));
      // ---- AUDIT ----
      case 'audit': return handleAudit(req, method, path.slice(1));
      default: return error('Ruta no encontrada', 404);
    }
  } catch (e: any) {
    console.error('API Error:', e);
    return error(e.message || 'Error interno del servidor', 500);
  }
}

// ============================================================
// AUTH HANDLER
// ============================================================
async function handleAuth(req: Request, method: string, path: string[]): Promise<Response> {
  if (method === 'POST' && path[0] === 'login') {
    const { email, password } = await req.json();
    const client = createClient({ baseUrl: BASE_URL, anonKey: ANON_KEY });
    const { data, error: err } = await client.auth.signInWithPassword({ email, password });
    if (err) return error(err.message, 401);
    return json({
      accessToken: data?.accessToken,
      user: {
        id: data?.user?.id,
        email: data?.user?.email,
        name: (data?.user as any)?.profile?.name,
        role: (data?.user as any)?.profile?.role,
      },
    });
  }

  if (method === 'GET' && path[0] === 'me') {
    const auth = await authenticate(req);
    if (auth instanceof Response) return auth;
    const { data } = await auth.client.auth.getCurrentUser();
    return json({
      id: data?.user?.id,
      email: data?.user?.email,
      name: (data?.user as any)?.profile?.name,
      role: (data?.user as any)?.profile?.role,
    });
  }

  if (method === 'PUT' && path[0] === 'profile') {
    const auth = await authenticate(req);
    if (auth instanceof Response) return auth;
    const body = await req.json();
    const { data } = await auth.client.auth.setProfile(body);
    return json(data);
  }

  return error('Método no permitido', 405);
}

// ============================================================
// CATEGORIES HANDLER
// ============================================================
async function handleCategories(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && !path[0]) {
    const page = parseInt(new URL(req.url).searchParams.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    const { data, count } = await db.from('categories').select('*', { count: 'exact' }).range(from, to).order('name');
    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('categories').select('*, products(*)').eq('id', path[0]).single();
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('categories').insert([{ name: body.name, description: body.description }]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('categories').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'DELETE' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    await db.from('categories').delete().eq('id', path[0]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// PRODUCTS HANDLER
// ============================================================
async function handleProducts(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  if (method === 'GET' && !path[0]) {
    const page = parseInt(sp.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    let q = db.from('products').select('*, categories(name)', { count: 'exact' }).range(from, to).order('name');
    if (sp.get('category_id')) q = q.eq('category_id', sp.get('category_id')!);
    if (sp.get('active') !== null) q = q.eq('active', sp.get('active') === 'true');
    if (sp.get('search')) q = q.ilike('name', `%${sp.get('search')}%`);
    const { data, count } = await q;
    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('products').select('*, categories(name), inventory(*)').eq('id', path[0]).single();
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('products').insert([body]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('products').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'DELETE' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    await db.from('products').update({ active: false }).eq('id', path[0]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// TABLES HANDLER
// ============================================================
async function handleTables(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  if (method === 'GET' && !path[0]) {
    const page = parseInt(sp.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    const { data, count } = await db.from('tables').select('*', { count: 'exact' }).range(from, to).order('table_number');
    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('tables').select('*, orders(*)').eq('id', path[0]).single();
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('tables').insert([body]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('tables').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'PATCH' && path[0] === 'status' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { status } = await req.json();
    const { data } = await db.from('tables').update({ status }).eq('id', path[1]).select();
    return json(data?.[0]);
  }

  if (method === 'DELETE' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    await db.from('tables').update({ active: false }).eq('id', path[0]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// CASH REGISTER HANDLER
// ============================================================
async function handleCashRegister(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && !path[0]) {
    const { data } = await db.from('cash_registers').select('*, auth:user_id(email, profile)').order('created_at', { ascending: false }).limit(10);
    return json(data);
  }

  if (method === 'GET' && path[0] === 'current') {
    const { data } = await db.from('cash_registers').select('*').eq('status', 'abierta').maybeSingle();
    return json(data);
  }

  if (method === 'GET' && path[0] === 'history') {
    const { data } = await db.from('cash_registers').select('*').order('created_at', { ascending: false });
    return json(data);
  }

  if (method === 'POST' && path[0] === 'open') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const current = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
    if (current.data) return error('Ya hay una caja abierta', 400);
    const { initial_amount, observations } = await req.json();
    const { data } = await db.from('cash_registers').insert([{ user_id: user.id, initial_amount, observations }]).select();
    return json(data?.[0], 201);
  }

  if (method === 'POST' && path[0] === 'close' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { counted_cash, observations } = await req.json();
    const register = await db.from('cash_registers').select('*').eq('id', path[1]).single();
    if (!register.data || register.data.status === 'cerrada') return error('Caja no encontrada o ya cerrada', 400);
    const reg = register.data;
    const expected = Number(reg.initial_amount) + Number(reg.total_sales) + Number(reg.total_manual_income) - Number(reg.total_manual_expenses);
    const diff = counted_cash - expected;
    const { data } = await db.from('cash_registers').update({
      closed_at: new Date().toISOString(),
      counted_cash, expected_cash: expected, difference: diff,
      status: 'cerrada', observations,
    }).eq('id', path[1]).select();
    return json(data?.[0]);
  }

  if (method === 'POST' && path[0] === 'movement') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('cash_register_movements').insert([{ ...body, user_id: user.id }]).select();
    // Update cash register totals
    const field = body.type === 'ingreso_manual' ? 'total_manual_income' : 'total_manual_expenses';
    await db.rpc('update_cash_register_totals' as any, { register_id: body.cash_register_id });
    return json(data?.[0], 201);
  }

  return error('Método no permitido', 405);
}

// ============================================================
// ORDERS HANDLER
// ============================================================
async function handleOrders(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  if (method === 'GET' && !path[0]) {
    const page = parseInt(sp.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    let q = db.from('orders').select('*, tables(table_number), order_items(*, products(name))', { count: 'exact' })
      .range(from, to).order('created_at', { ascending: false });
    if (sp.get('status')) q = q.eq('status', sp.get('status')!);
    if (sp.get('table_id')) q = q.eq('table_id', sp.get('table_id')!);
    const { data, count } = await q;
    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('orders').select('*, tables(*), order_items(*, products(*)), payments(*), invoices(*)').eq('id', path[0]).single();
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    // Check if cash register is open
    const reg = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
    if (!reg.data) return error('No hay caja abierta. Debe abrir caja primero.', 400);
    const body = await req.json();
    const { items, ...orderData } = body;
    if (!items?.length) return error('El pedido debe tener al menos un item', 400);

    // Validate stock for inventory-tracked products
    for (const item of items) {
      const inv = await db.from('inventory').select('stock_current').eq('product_id', item.product_id).maybeSingle();
      if (inv.data && Number(inv.data.stock_current) < item.quantity) {
        const prod = await db.from('products').select('name').eq('id', item.product_id).single();
        return error(`Stock insuficiente para ${prod.data?.name || 'producto'}`, 400);
      }
    }

    // Create order with items
    const { data: order } = await db.from('orders').insert([{ ...orderData, user_id: user.id }]).select().single();
    if (!order) return error('Error al crear pedido', 500);

    const orderItems = items.map((i: any) => ({ order_id: order.id, product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price, discount: i.discount || 0, notes: i.notes }));
    await db.from('order_items').insert(orderItems);

    // Calculate totals
    const subtotal = orderItems.reduce((s: number, i: any) => s + (i.quantity * i.unit_price - i.discount), 0);
    const iva = orderItems.reduce((s: number, i: any) => {
      const itemSub = i.quantity * i.unit_price - i.discount;
      return s + itemSub * 0.19;
    }, 0);
    const total = subtotal + iva - (orderData.discount || 0);
    await db.from('orders').update({ subtotal, iva, total }).eq('id', order.id);

    // Update table status
    if (order.table_id) {
      await db.from('tables').update({ status: 'ocupada' }).eq('id', order.table_id);
    }

    const finalOrder = await db.from('orders').select('*, order_items(*, products(name))').eq('id', order.id).single();
    return json(finalOrder.data, 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('orders').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  // Change order status
  if (method === 'PATCH' && path[0] === 'status' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { status, notes } = await req.json();
    const { data } = await db.from('orders').update({ status, notes }).eq('id', path[1]).select();
    return json(data?.[0]);
  }

  return error('Método no permitido', 405);
}

// ============================================================
// KITCHEN HANDLER
// ============================================================
async function handleKitchen(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && path[0] === 'queue') {
    const { data } = await db.from('orders').select('*, tables(table_number), order_items(*, products(name))')
      .in('status', ['EN_COLA_COCINA', 'EN_PREPARACION']).order('created_at');
    return json(data);
  }

  if (method === 'GET' && path[0] === 'ready') {
    const { data } = await db.from('orders').select('*, tables(table_number), order_items(*, products(name))')
      .eq('status', 'LISTO').order('updated_at', { ascending: false });
    return json(data);
  }

  if ((method === 'PATCH' || method === 'POST') && path[0] === 'accept' && path[1]) {
    const r = requireRole(user, ['cocinero', 'gerente']);
    if (r) return r;
    const { data } = await db.from('orders').update({ status: 'EN_PREPARACION' }).eq('id', path[1]).eq('status', 'EN_COLA_COCINA').select();
    if (!data?.length) {
      const check = await db.from('orders').select('id, status').eq('id', path[1]).maybeSingle();
      const currentStatus = check?.data?.status || 'no encontrada';
      return error(`Pedido no encontrado o no está en cola (status actual: ${currentStatus})`, 404);
    }
    return json(data[0]);
  }

  if ((method === 'PATCH' || method === 'POST') && path[0] === 'mark-ready' && path[1]) {
    const r = requireRole(user, ['cocinero', 'gerente']);
    if (r) return r;
    const { data, error: updateErr } = await db.from('orders').update({ status: 'LISTO' }).eq('id', path[1]).in('status', ['EN_PREPARACION', 'EN_COLA_COCINA']).select();
    if (updateErr || !data?.length) {
      const check = await db.from('orders').select('id, status').eq('id', path[1]).maybeSingle();
      const currentStatus = check?.data?.status || 'no encontrada';
      return error(`Pedido no encontrado o no está en preparación (status actual: ${currentStatus})`, 404);
    }
    const order = data[0];
    // Create notification
    await db.from('notifications').insert([{
      type: 'PLATO_LISTO', message: `Pedido #${order.id.slice(0, 8)} de mesa ${order.table_id?.slice(0, 8) || 'mostrador'} está listo`,
      reference_id: order.id, reference_type: 'order',
    }]);
    return json(order);
  }

  if ((method === 'PATCH' || method === 'POST') && path[0] === 'item-status' && path[1]) {
    const r = requireRole(user, ['cocinero', 'gerente']);
    if (r) return r;
    const { status } = await req.json();
    const { data } = await db.from('order_items').update({ status }).eq('id', path[1]).select();
    return json(data?.[0]);
  }

  if (method === 'POST' && path[0] === 'incident') {
    const { order_id, message } = await req.json();
    await db.from('notifications').insert([{ type: 'PEDIDO_RETRASADO', message, reference_id: order_id, reference_type: 'order' }]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// PAYMENTS HANDLER
// ============================================================
async function handlePayments(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && path[0] === 'order' && path[1]) {
    const { data } = await db.from('payments').select('*').eq('order_id', path[1]);
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, type, amount, reference } = body;

    // Validate payment doesn't exceed total
    const { data: order } = await db.from('orders').select('total, status').eq('id', order_id).single();
    if (!order) return error('Pedido no encontrado', 404);

    const { data: payments } = await db.from('payments').select('amount').eq('order_id', order_id);
    const paidSoFar = payments?.reduce((s: number, p: any) => s + Number(p.amount), 0) || 0;
    const orderTotal = Number(order.total);
    if (paidSoFar + Number(amount) > orderTotal) {
      return error(`El pago excede el total. Pendiente: $${orderTotal - paidSoFar}`, 400);
    }

    const { data: payment } = await db.from('payments').insert([{ order_id, type, amount, reference, user_id: user.id }]).select().single();

    // Check if order is fully paid
    const newPaid = (paidSoFar + Number(amount));
    if (newPaid >= orderTotal) {
      // Send to kitchen queue directly (avoids intermediate PAGADO state)
      await db.from('orders').update({ status: 'EN_COLA_COCINA' }).eq('id', order_id);

      // Deduct stock
      const { data: items } = await db.from('order_items').select('product_id, quantity').eq('order_id', order_id);
      if (items) {
        for (const item of items) {
          const inv = await db.from('inventory').select('id, stock_current').eq('product_id', item.product_id).maybeSingle();
          if (inv.data) {
            const before = Number(inv.data.stock_current);
            const after = Math.max(0, before - item.quantity);
            await db.from('inventory').update({ stock_current: after }).eq('id', inv.data.id);
            await db.from('inventory_movements').insert([{
              inventory_id: inv.data.id, product_id: item.product_id,
              type: 'venta', quantity: item.quantity, stock_before: before, stock_after: after,
              user_id: user.id, observation: `Venta orden #${order_id.slice(0, 8)}`,
            }]);
            // Check stock low
            if (after <= (await db.from('inventory').select('stock_minimum').eq('id', inv.data.id).single()).data?.stock_minimum) {
              await db.from('notifications').insert([{
                type: 'STOCK_BAJO', message: `Stock bajo para producto`,
                reference_id: item.product_id, reference_type: 'product',
              }]);
            }
          }
        }
      }

      // Update table
      if (order.table_id) {
        await db.from('tables').update({ status: 'pendiente_pago' }).eq('id', order.table_id);
      }
    }

    return json(payment, 201);
  }

  return error('Método no permitido', 405);
}

// ============================================================
// INVOICES HANDLER
// ============================================================
async function handleInvoices(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && !path[0]) {
    const page = parseInt(new URL(req.url).searchParams.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    const { data, count } = await db.from('invoices').select('*, orders(table_id, tables(table_number))', { count: 'exact' })
      .range(from, to).order('created_at', { ascending: false });
    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('invoices').select('*, invoice_items(*, products(name)), credit_notes(*)').eq('id', path[0]).single();
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, ...customer } = body;

    const { data: order } = await db.from('orders').select('*, order_items(*, products(*))').eq('id', order_id).single();
    if (!order) return error('Pedido no encontrado', 404);
    if (order.status !== 'PAGADO' && order.status !== 'FINALIZADO') return error('El pedido debe estar pagado', 400);

    const invoiceNum = `INV-${Date.now()}`;
    const cufe = `CUFE-${crypto.randomUUID().replace(/-/g, '').toUpperCase()}`;
    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${cufe}`;

    const { data: invoice } = await db.from('invoices').insert([{
      order_id, invoice_number: invoiceNum, status: 'emitida',
      customer_name: customer.customer_name, customer_document_type: customer.customer_document_type,
      customer_document_number: customer.customer_document_number, customer_email: customer.customer_email,
      customer_phone: customer.customer_phone, customer_address: customer.customer_address,
      total: Number(order.total), iva_total: Number(order.iva), cufe, qr_code: qr,
    }]).select().single();

    // Create invoice items
    for (const item of order.order_items || []) {
      await db.from('invoice_items').insert([{
        invoice_id: invoice.id, product_id: item.product_id,
        description: item.products?.name, quantity: item.quantity,
        unit_price: Number(item.unit_price), iva_percentage: item.products?.iva_percentage || 19,
        iva_amount: Number(item.unit_price) * item.quantity * 0.19,
        subtotal: Number(item.unit_price) * item.quantity,
      }]);
    }

    // Simulate email
    console.log(`[EMAIL] Factura ${invoiceNum} enviada a ${customer.customer_email || 'N/A'}`);
    await db.from('invoices').update({ email_sent: true, sent_at: new Date().toISOString() }).eq('id', invoice.id);

    const finalInvoice = await db.from('invoices').select('*, invoice_items(*, products(name))').eq('id', invoice.id).single();
    return json(finalInvoice.data, 201);
  }

  if (method === 'POST' && path[0] === 'credit-note') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { invoice_id, reason, total } = await req.json();
    const noteNum = `NC-${Date.now()}`;
    const { data } = await db.from('credit_notes').insert([{ invoice_id, credit_note_number: noteNum, reason, total, user_id: user.id }]).select().single();
    await db.from('invoices').update({ status: 'anulada' }).eq('id', invoice_id);
    return json(data, 201);
  }

  if (method === 'POST' && path[0] === 'resend-email' && path[1]) {
    const { data: invoice } = await db.from('invoices').select('invoice_number, customer_email').eq('id', path[1]).single();
    if (!invoice) return error('Factura no encontrada', 404);
    console.log(`[EMAIL] Reenvío factura ${invoice.invoice_number} a ${invoice.customer_email}`);
    await db.from('invoices').update({ email_sent: true, sent_at: new Date().toISOString() }).eq('id', path[1]);
    return json({ success: true, message: 'Factura reenviada' });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// INVENTORY HANDLER
// ============================================================
async function handleInventory(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && !path[0]) {
    const { data } = await db.from('inventory').select('*, products(name, code), suppliers(name)').order('products(name)');
    return json(data);
  }

  if (method === 'GET' && path[0] === 'low-stock') {
    const { data } = await db.from('inventory').select('*, products(name, code)').where('stock_current <= stock_minimum');
    return json(data);
  }

  if (method === 'GET' && path[0] === 'movements') {
    const page = parseInt(new URL(req.url).searchParams.get('page') || '1');
    const { from, to, pageSize } = paginate(page);
    const { data, count } = await db.from('inventory_movements').select('*, products(name)', { count: 'exact' })
      .range(from, to).order('created_at', { ascending: false });
    return json({ data, count, page, pageSize });
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('inventory').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'POST' && path[0] === 'movement') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const { product_id, type, quantity, observation } = await req.json();
    const inv = await db.from('inventory').select('id, stock_current').eq('product_id', product_id).single();
    if (!inv.data) return error('Producto sin inventario registrado', 404);
    const before = Number(inv.data.stock_current);
    const after = type === 'compra' || type === 'ajuste' ? before + quantity : Math.max(0, before - quantity);
    await db.from('inventory').update({ stock_current: after }).eq('id', inv.data.id);
    const { data } = await db.from('inventory_movements').insert([{
      inventory_id: inv.data.id, product_id, type, quantity,
      stock_before: before, stock_after: after,
      user_id: user.id, observation,
    }]).select();
    return json(data?.[0], 201);
  }

  return error('Método no permitido', 405);
}

// ============================================================
// SUPPLIERS HANDLER
// ============================================================
async function handleSuppliers(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET') {
    const { data } = await db.from('suppliers').select('*').order('name');
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('suppliers').insert([body]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('suppliers').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'DELETE' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    await db.from('suppliers').update({ active: false }).eq('id', path[0]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// REPORTS HANDLER
// ============================================================
async function handleReports(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const r = requireRole(user, ['gerente']);
  if (r) return r;

  const sp = new URL(req.url).searchParams;
  const from = sp.get('from') || new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const to = sp.get('to') || new Date().toISOString();

  if (method === 'GET' && path[0] === 'sales') {
    const { data: orders } = await db.from('orders')
      .select('id, total, iva, discount, user_id, created_at, tables(table_number)')
      .gte('created_at', from).lte('created_at', to)
      .in('status', ['PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO']);
    const total = orders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;
    return json({ orders, total, count: orders?.length || 0, from, to });
  }

  if (method === 'GET' && path[0] === 'by-cashier') {
    const { data } = await db.from('orders')
      .select('user_id, total, created_at')
      .gte('created_at', from).lte('created_at', to)
      .in('status', ['PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO']);
    const byUser: Record<string, { total: number; count: number }> = {};
    for (const o of data || []) {
      if (!byUser[o.user_id]) byUser[o.user_id] = { total: 0, count: 0 };
      byUser[o.user_id].total += Number(o.total);
      byUser[o.user_id].count++;
    }
    return json(byUser);
  }

  if (method === 'GET' && path[0] === 'top-products') {
    const { data: items } = await db.from('order_items')
      .select('product_id, quantity, products(name)')
      .gte('created_at', from).lte('created_at', to);
    const byProd: Record<string, { name: string; quantity: number }> = {};
    for (const i of items || []) {
      const pid = i.product_id;
      if (!byProd[pid]) byProd[pid] = { name: (i as any).products?.name || pid, quantity: 0 };
      byProd[pid].quantity += i.quantity;
    }
    const sorted = Object.entries(byProd).sort((a, b) => b[1].quantity - a[1].quantity);
    return json({ top: sorted.slice(0, 10), bottom: sorted.reverse().slice(0, 10) });
  }

  if (method === 'GET' && path[0] === 'low-stock') {
    const { data } = await db.from('inventory').select('*, products(name, code)').where('stock_current <= stock_minimum');
    return json(data);
  }

  if (method === 'GET' && path[0] === 'profit') {
    const { data: orders } = await db.from('orders')
      .select('total, created_at')
      .gte('created_at', from).lte('created_at', to)
      .in('status', ['PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO']);
    const totalSales = orders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;

    const { data: movements } = await db.from('inventory_movements')
      .select('quantity, inventory(cost)')
      .eq('type', 'venta')
      .gte('created_at', from).lte('created_at', to);
    const costOfSales = movements?.reduce((s: number, m: any) => s + (m.quantity * Number(m.inventory?.cost || 0)), 0) || 0;
    const grossProfit = totalSales - costOfSales;

    const { data: expenses } = await db.from('cash_register_movements')
      .select('amount').eq('type', 'egreso_manual')
      .gte('created_at', from).lte('created_at', to);
    const totalExpenses = expenses?.reduce((s: number, e: any) => s + Number(e.amount), 0) || 0;
    const netProfit = grossProfit - totalExpenses;

    return json({ totalSales, costOfSales, grossProfit, totalExpenses, netProfit });
  }

  if (method === 'GET' && path[0] === 'export' && path[1] === 'csv') {
    const { data: orders } = await db.from('orders')
      .select('id, total, iva, status, created_at, tables(table_number)')
      .gte('created_at', from).lte('created_at', to);
    let csv = 'ID,Total,IVA,Estado,Mesa,Fecha\n';
    for (const o of orders || []) {
      csv += `${o.id},${o.total},${o.iva},${o.status},${(o as any).tables?.table_number || ''},${o.created_at}\n`;
    }
    return new Response(csv, {
      headers: { ...CORS_HEADERS, 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename=reporte.csv' },
    });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// NOTIFICATIONS HANDLER
// ============================================================
async function handleNotifications(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET') {
    const { data } = await db.from('notifications')
      .select('*')
      .or(`user_id.eq.${user.id},user_id.is.null`)
      .order('created_at', { ascending: false }).limit(50);
    return json(data);
  }

  if (method === 'GET' && path[0] === 'unread') {
    const { data, count } = await db.from('notifications')
      .select('*', { count: 'exact' })
      .eq('read', false)
      .or(`user_id.eq.${user.id},user_id.is.null`);
    return json({ data, count });
  }

  if (method === 'PATCH' && path[0] === 'read' && path[1]) {
    await db.from('notifications').update({ read: true }).eq('id', path[1]);
    return json({ success: true });
  }

  if (method === 'PATCH' && path[0] === 'read-all') {
    await db.from('notifications').update({ read: true }).eq('read', false).or(`user_id.eq.${user.id},user_id.is.null`);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// AUDIT HANDLER
// ============================================================
async function handleAudit(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const r = requireRole(user, ['gerente']);
  if (r) return r;

  const sp = new URL(req.url).searchParams;
  const page = parseInt(sp.get('page') || '1');
  const pageSize = parseInt(sp.get('pageSize') || '50');
  const { from, to } = paginate(page, pageSize);
  const { data, count } = await client.database.from('audit_logs')
    .select('*', { count: 'exact' }).range(from, to).order('created_at', { ascending: false });
  return json({ data, count, page, pageSize });
}
