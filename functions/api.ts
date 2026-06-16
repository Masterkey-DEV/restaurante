import { createClient } from 'npm:@insforge/sdk@latest';

// ============================================================
// Environment & Configuration
// ============================================================
const BASE_URL = Deno.env.get('INSFORGE_BASE_URL') || 'https://n89dh6y6.us-east.insforge.app';
const ANON_KEY = Deno.env.get('ANON_KEY') || '';
const API_KEY = Deno.env.get('API_KEY') || '';
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') || 'https://n89dh6y6.insforge.site,http://localhost:3000').split(',').map(s => s.trim());

const FACTURAS_API_URL = Deno.env.get('FACTURAS_API_URL') || '';
const DIAN_ENABLED = FACTURAS_API_URL.length > 0;

const ACTIVE_ORDER_STATUSES = ['PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO'];

type UserRole = 'gerente' | 'cajero' | 'cocinero';
type AuthUser = { id: string; email: string; role: UserRole };

// ============================================================
// Rate Limiter (in-memory, best-effort for serverless)
// ============================================================
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 60_000; // 1 minute

function checkLoginRateLimit(ip: string): Response | null {
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (entry && now < entry.resetAt && entry.count >= MAX_LOGIN_ATTEMPTS) {
    const waitSec = Math.ceil((entry.resetAt - now) / 1000);
    return error(`Demasiados intentos. Intente de nuevo en ${waitSec} segundos.`, 429);
  }

  if (!entry || now >= entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count++;
  }
  return null;
}

function corsHeaders(origin?: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

// ============================================================
// Helpers
// ============================================================
const json = (data: unknown, status = 200, origin?: string | null) => {
  let body: string;
  try {
    body = data !== undefined ? JSON.stringify(data) : 'null';
  } catch (e: any) {
    console.error('json(): Error serializing data', e, typeof data, data);
    body = JSON.stringify({ error: 'Error al serializar respuesta' });
    status = 500;
  }
  return new Response(body, { status, headers: { ...corsHeaders(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate' } });
};

const error = (message: string, status = 400, origin?: string | null) => json({ error: message }, status, origin);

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
// Shared helpers
// ============================================================
function calculateInvoiceDetails(items: any[], config?: any) {
  const subtotal = items.reduce((s: number, i: any) => s + Number(i.unit_price) * i.quantity, 0);
  const ivaGroups = new Map<number, { base: number; tax: number }>();
  for (const item of items) {
    const pct = Number(item.products?.iva_percentage || 19);
    const base = Number(item.unit_price) * item.quantity;
    const g = ivaGroups.get(pct) || { base: 0, tax: 0 };
    g.base += base;
    g.tax += base * (pct / 100);
    ivaGroups.set(pct, g);
  }
  const ivaTotal = Array.from(ivaGroups.values()).reduce((s, g) => s + g.tax, 0);
  const ivaBreakdown = Array.from(ivaGroups.entries()).map(([pct, g]) => ({ base: g.base, percentage: pct, tax: g.tax }));

  const impoconsumo = items.reduce((s: number, i: any) => s + Number(i.unit_price) * i.quantity * 0.08, 0);
  const bagTax = 0;
  const totalNeto = subtotal + ivaTotal + impoconsumo + bagTax;
  const totalLineas = items.length;

  const invoiceNum = `INV-${Date.now()}`;
  const cufe = `CUFE-${crypto.randomUUID().replace(/-/g, '').toUpperCase()}`;
  const trackId = crypto.randomUUID().replace(/-/g, '').toUpperCase().slice(0, 20);
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${cufe}`;

  return { subtotal, ivaTotal, ivaBreakdown, impoconsumo, bagTax, totalNeto, totalLineas, invoiceNum, cufe, trackId, qr };
}

const DOC_TYPE_MAP: Record<string, string> = {
  'CC': '13', 'NIT': '31', 'CE': '22', 'Pasaporte': '41', 'Otro': '13',
};
const PAYMENT_TYPE_MAP: Record<string, string> = {
  'Efectivo': '10', 'Tarjeta Debito': '02', 'Tarjeta Credito': '01', 'Transferencia': '42',
};

function mapDocType(docType: string): string { return DOC_TYPE_MAP[docType] || '13'; }
function mapPaymentType(paymentType: string): string { return PAYMENT_TYPE_MAP[paymentType] || '10'; }

interface DianBackendResponse {
  numero_factura: string;
  cufe: string;
  track_id?: string;
  fecha_emision: string;
  estado_dian: string;
  mensaje_dian: string;
  totales: { subtotal: string; total_iva: string; total_a_pagar: string; moneda: string };
  xml_bytes: number;
}

function hasCustomerInvoiceData(cd?: Record<string, any>): boolean {
  return !!(cd?.customer_name && cd?.customer_document_type && cd?.customer_document_number && cd?.customer_email);
}

function buildDianPayload(items: any[], customerData: Record<string, any>, payments?: any[]): Record<string, any> {
  return {
    receptor: {
      tipo_documento: mapDocType(customerData.customer_document_type || 'CC'),
      numero_documento: customerData.customer_document_number || '',
      nombre: customerData.customer_name || 'Consumidor Final',
      correo: customerData.customer_email || 'sin-correo@anonimo.com',
      direccion: customerData.customer_address || 'No especificada',
      ciudad: 'Colombia',
      departamento_codigo: '11',
    },
    items: items.map((item) => {
      const pct = Number(item.products?.iva_percentage || 19);
      const price = Number(item.unit_price);
      return {
        descripcion: item.products?.name || item.description || 'Producto',
        cantidad: Number(item.quantity),
        precio_unitario: Number(price.toFixed(2)),
        unidad: 'EA',
        impuesto: { codigo: pct > 0 ? '01' : 'ZZ', porcentaje: pct },
      };
    }),
    forma_pago: '1',
    medio_pago: payments?.length ? mapPaymentType(payments[0].type) : '10',
    nota: null,
  };
}

async function callDianBackend(payload: Record<string, any>): Promise<DianBackendResponse | null> {
  if (!DIAN_ENABLED) return null;
  try {
    const res = await fetch(`${FACTURAS_API_URL}/facturas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.error(`[DIAN] Error ${res.status}: ${errBody}`);
      return null;
    }
    return await res.json() as DianBackendResponse;
  } catch (e: any) {
    console.error(`[DIAN] Network error: ${e.message}`);
    return null;
  }
}

async function autoCreateInvoice(db: any, orderId: string, userId: string, customerData?: Record<string, any>, frontendDianResult?: DianBackendResponse | null): Promise<void> {
  const { data: order } = await db.from('orders').select('id, total, subtotal').eq('id', orderId).single();
  if (!order) return;
  const { data: existing } = await db.from('invoices').select('id').eq('order_id', orderId).maybeSingle();
  if (existing) return;

  const { data: items } = await db.from('order_items').select('product_id, quantity, unit_price, discount').eq('order_id', orderId);
  if (!items?.length) return;

  const subtotal = items.reduce((s: number, i: any) => s + (Number(i.unit_price) * i.quantity - Number(i.discount || 0)), 0);
  const ivaTotal = subtotal * 0.19;

  const cufe = `CUFE-${crypto.randomUUID().replace(/-/g, '').toUpperCase()}`;
  let invoiceNumber = `INV-${Date.now()}`;
  let status = 'emitida';
  let externalStatus = 'pendiente';
  let dianMsg: string | null = null;

  if (frontendDianResult) {
    invoiceNumber = frontendDianResult.numero_factura;
    externalStatus = frontendDianResult.estado_dian === 'VALIDADA' ? 'validada' : 'rechazada';
    status = frontendDianResult.estado_dian === 'VALIDADA' ? 'emitida' : 'rechazada';
    dianMsg = frontendDianResult.mensaje_dian;
  } else if (hasCustomerInvoiceData(customerData)) {
    const payload = {
      receptor: {
        tipo_documento: mapDocType(customerData!.customer_document_type || 'CC'),
        numero_documento: customerData!.customer_document_number || '',
        nombre: customerData!.customer_name || 'Consumidor Final',
        correo: customerData!.customer_email || 'sin-correo@anonimo.com',
        direccion: customerData!.customer_address || 'No especificada',
        ciudad: 'Colombia', departamento_codigo: '11',
      },
      items: items.map((i: any) => ({
        descripcion: 'Producto', cantidad: i.quantity,
        precio_unitario: Number(Number(i.unit_price).toFixed(2)),
        unidad: 'EA', impuesto: { codigo: '01', porcentaje: 19 },
      })),
      forma_pago: '1', medio_pago: '10', nota: null,
    };
    const dianRes = await callDianBackend(payload);
    if (dianRes) {
      invoiceNumber = dianRes.numero_factura;
      externalStatus = dianRes.estado_dian === 'VALIDADA' ? 'validada' : 'rechazada';
      status = dianRes.estado_dian === 'VALIDADA' ? 'emitida' : 'rechazada';
      dianMsg = dianRes.mensaje_dian;
    } else {
      status = 'pendiente';
    }
  }

  const invoiceData: Record<string, any> = {
    order_id: orderId, invoice_number: invoiceNumber, status, external_status: externalStatus,
    subtotal, total: Number(order.total), iva_total: ivaTotal,
    cufe, qr_code: `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(cufe)}`,
  };
  if (customerData?.customer_name) invoiceData.customer_name = customerData.customer_name;
  if (customerData?.customer_document_type) invoiceData.customer_document_type = customerData.customer_document_type;
  if (customerData?.customer_document_number) invoiceData.customer_document_number = customerData.customer_document_number;
  if (customerData?.customer_email) invoiceData.customer_email = customerData.customer_email;
  if (customerData?.customer_phone) invoiceData.customer_phone = customerData.customer_phone;
  if (customerData?.customer_address) invoiceData.customer_address = customerData.customer_address;
  if (dianMsg) invoiceData.mensaje_dian = dianMsg;

  const { data: invoice } = await db.from('invoices').insert([invoiceData]).select().single();
  if (!invoice) return;

  const invoiceItems = items.map((item: any) => {
    const amt = Number(item.unit_price) * item.quantity;
    return {
      invoice_id: invoice.id, product_id: item.product_id,
      quantity: item.quantity, unit_price: Number(item.unit_price),
      iva_percentage: 19, iva_amount: amt * 0.19, subtotal: amt,
    };
  });
  await db.from('invoice_items').insert(invoiceItems);
}

async function deductStockForOrder(db: any, orderId: string, userId: string): Promise<void> {
  const { data: items } = await db.from('order_items').select('product_id, quantity').eq('order_id', orderId);
  if (!items) return;

  const movements: any[] = [];
  const lowStockAlerts: any[] = [];

  for (const item of items) {
    const { data, error: rpcErr } = await db.rpc('fn_deduct_stock', {
      p_product_id: item.product_id,
      p_quantity: item.quantity,
    }) as any;

    if (rpcErr) {
      console.error(`[deductStock] RPC error for product ${item.product_id}:`, rpcErr);
      continue;
    }

    if (!data || data.length === 0) continue;
    const [row] = data;

    if (!row.success) {
      console.error(`[deductStock] Stock insuficiente para producto ${item.product_id}: tiene ${row.stock_before}, necesita ${item.quantity}`);
      continue;
    }

    // Record the movement
    movements.push({
      inventory_id: row.inventory_id || null,
      product_id: item.product_id,
      type: 'venta',
      quantity: item.quantity,
      stock_before: Number(row.stock_before),
      stock_after: Number(row.stock_after),
      user_id: userId,
      observation: `Venta orden #${orderId.slice(0, 8)}`,
    });

    // Check low stock
    if (Number(row.stock_after) <= Number(row.min_stock || 0)) {
      lowStockAlerts.push({
        type: 'STOCK_BAJO',
        message: `Stock bajo para producto`,
        reference_id: item.product_id,
        reference_type: 'product',
      });
    }
  }

  // Batch insert movements
  if (movements.length > 0) {
    await db.from('inventory_movements').insert(movements);
  }

  // Batch insert notifications
  if (lowStockAlerts.length > 0) {
    await db.from('notifications').insert(lowStockAlerts);
  }
}

// ============================================================
// Helper: Update status of all tables linked to an order
// ============================================================
async function setOrderTablesStatus(db: any, orderId: string, status: string): Promise<void> {
  const { data: orderTables } = await db.from('order_tables').select('table_id').eq('order_id', orderId);
  if (orderTables && orderTables.length > 0) {
    for (const ot of orderTables) {
      await db.from('tables').update({ status }).eq('id', ot.table_id);
    }
  } else {
    const { data: order } = await db.from('orders').select('table_id').eq('id', orderId).single();
    if (order?.table_id) {
      await db.from('tables').update({ status }).eq('id', order.table_id);
    }
  }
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
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req.headers.get('origin')) });

  const { path, method } = getRoute(req);
  const resource = path[0];

  console.log(`[REQUEST] ${method} /${path.join('/')}`);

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
      // ---- RESERVATIONS ----
      case 'reservations': return handleReservations(req, method, path.slice(1));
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
      // ---- USERS ----
      case 'users': return handleUsers(req, method, path.slice(1));
      // ---- CONFIG ----
      case 'config': return handleConfig(req, method, path.slice(1));
      // ---- RECIPES ----
      case 'recipes': return handleRecipes(req, method, path.slice(1));
      // ---- DASHBOARD ----
      case 'dashboard': return handleDashboard(req, method, path.slice(1));
      // ---- ANALYTICS ----
      case 'analytics': return handleAnalytics(req, method, path.slice(1));
      case 'maintenance': return handleMaintenance(req, method, path.slice(1));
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
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rateLimit = checkLoginRateLimit(ip);
    if (rateLimit) return rateLimit;

    const { email, password } = await req.json();
    const client = createClient({ baseUrl: BASE_URL, anonKey: ANON_KEY });
    const { data, error: err } = await client.auth.signInWithPassword({ email, password });
    if (err) return error(err.message, 401);
    const rawLogin = data?.user as any;
    return json({
      accessToken: data?.accessToken,
      user: {
        id: data?.user?.id,
        email: data?.user?.email,
        name: rawLogin?.profile?.name || rawLogin?.user_metadata?.name || '',
        role: rawLogin?.profile?.role || rawLogin?.user_metadata?.role || 'cajero',
      },
    });
  }

  if (method === 'GET' && path[0] === 'me') {
    const auth = await authenticate(req);
    if (auth instanceof Response) return auth;
    const { data } = await auth.client.auth.getCurrentUser();
    const rawMe = data?.user as any;
    return json({
      id: data?.user?.id,
      email: data?.user?.email,
      name: rawMe?.profile?.name || rawMe?.user_metadata?.name || '',
      role: rawMe?.profile?.role || rawMe?.user_metadata?.role || 'cajero',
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
    if (!data) return error('Categoría no encontrada', 404);
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    if (!body.name || !String(body.name).trim()) return error('El nombre es requerido', 400);
    const { data } = await db.from('categories').insert([{ name: body.name.trim(), description: body.description }]).select();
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
    if (!data) return error('Producto no encontrado', 404);
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    if (!body.name || !String(body.name).trim()) return error('El nombre del producto es requerido', 400);
    if (body.price === undefined || Number(body.price) < 0) return error('El precio debe ser un número positivo', 400);
    const { data } = await db.from('products').insert([{ ...body, name: body.name.trim() }]).select();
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
// RESERVATIONS HANDLER
// ============================================================
async function handleReservations(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  // POST /reservations — create with ±2h conflict check
  if (method === 'POST') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { table_id, customer_name, customer_phone, reservation_date, reservation_time, guest_count, notes } = body;

    if (!table_id || !customer_name || !reservation_date || !reservation_time || !guest_count) {
      return error('Campos requeridos: table_id, customer_name, reservation_date, reservation_time, guest_count', 400);
    }

    // Check table exists and is not out of service
    const { data: table } = await db.from('tables').select('id, status').eq('id', table_id).single();
    if (!table) return error('Mesa no encontrada', 404);

    // Fetch all active reservations for this table on this date to check ±2h overlap
    const { data: active } = await db.from('reservations')
      .select('id, reservation_time')
      .eq('table_id', table_id)
      .eq('reservation_date', reservation_date)
      .in('status', ['Pendiente', 'Confirmada']);

    if (active && active.length > 0) {
      const reqTime = new Date(`2000-01-01T${reservation_time}`);
      for (const r of active) {
        const existingTime = new Date(`2000-01-01T${r.reservation_time}`);
        const diffMs = Math.abs(reqTime.getTime() - existingTime.getTime());
        if (diffMs <= 2 * 60 * 60 * 1000) {
          return error(`Conflicto de horario: la mesa ya tiene una reserva a las ${r.reservation_time.slice(0, 5)} (margen de 2h)`, 409);
        }
      }
    }

    const { data: reservation } = await db.from('reservations').insert([{
      table_id, customer_name, customer_phone, reservation_date,
      reservation_time, guest_count, notes, created_by: user.id,
    }]).select().single();

    return json(reservation, 201);
  }

  // GET /reservations — list with optional date filter
  if (method === 'GET' && !path[0]) {
    let q = db.from('reservations').select('*, tables(table_number, capacity)').order('reservation_date, reservation_time');
    if (sp.get('date')) q = q.eq('reservation_date', sp.get('date')!);
    if (sp.get('status')) q = q.eq('status', sp.get('status')!);
    if (sp.get('table_id')) q = q.eq('table_id', sp.get('table_id')!);
    const { data } = await q;
    return json(data);
  }

  // GET /reservations/:id
  if (method === 'GET' && path[0]) {
    const { data } = await db.from('reservations').select('*, tables(table_number, capacity)').eq('id', path[0]).single();
    if (!data) return error('Reserva no encontrada', 404);
    return json(data);
  }

  // PATCH /reservations/:id — update status (Confirmar / Cancelar / Completar)
  if (method === 'PATCH' && path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { status, ...rest } = await req.json();
    const validStatuses = ['Pendiente', 'Confirmada', 'Cancelada', 'Completada'];
    if (status && !validStatuses.includes(status)) return error('Estado no válido', 400);

    if (status === 'Confirmada') {
      const { data: existing } = await db.from('reservations').select('id, table_id, reservation_date, reservation_time').eq('id', path[0]).single();
      if (!existing) return error('Reserva no encontrada', 404);

      const { data: conflicts } = await db.from('reservations')
        .select('id, reservation_time')
        .eq('table_id', existing.table_id)
        .eq('reservation_date', existing.reservation_date)
        .in('status', ['Confirmada'])
        .neq('id', path[0]);

      if (conflicts && conflicts.length > 0) {
        const reqTime = new Date(`2000-01-01T${existing.reservation_time}`);
        for (const c of conflicts) {
          const conflictTime = new Date(`2000-01-01T${c.reservation_time}`);
          if (Math.abs(reqTime.getTime() - conflictTime.getTime()) <= 2 * 60 * 60 * 1000) {
            return error(`Conflicto: ya hay otra reserva confirmada a las ${c.reservation_time.slice(0, 5)}`, 409);
          }
        }
      }
    }

    const { data } = await db.from('reservations').update({ ...rest, ...(status ? { status } : {}) }).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  // DELETE /reservations/:id
  if (method === 'DELETE' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    await db.from('reservations').delete().eq('id', path[0]);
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
    if (!data) return error('Mesa no encontrada', 404);
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    if (body.table_number === undefined || Number(body.table_number) <= 0) return error('El número de mesa es requerido y debe ser mayor a 0', 400);
    const { data } = await db.from('tables').insert([{ table_number: Number(body.table_number), capacity: body.capacity || 4 }]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('tables').update(body).eq('id', path[0]).select();
    if (!data || data.length === 0) return error('Mesa no encontrada', 404);
    return json(data[0]);
  }

  if (method === 'PATCH' && path[0] === 'status' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    let body: any;
    try { body = await req.json(); } catch { return error('Cuerpo de solicitud inválido', 400); }
    const { status } = body;
    const validStatuses = ['libre', 'ocupada', 'reservada', 'pendiente_pago', 'en_limpieza', 'fuera_servicio'];
    if (!validStatuses.includes(status)) return error('Estado no válido', 400);

    if (status === 'fuera_servicio' || status === 'en_limpieza') {
      const { data: directOrders } = await db.from('orders')
        .select('id')
        .eq('table_id', path[1])
        .in('status', ['GENERADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO'])
        .limit(1);
      if (directOrders && directOrders.length > 0) {
        return error('No se puede cambiar el estado: la mesa tiene pedidos activos', 400);
      }
      const { data: otOrders } = await db.from('order_tables')
        .select('order_id')
        .eq('table_id', path[1]);
      if (otOrders && otOrders.length > 0) {
        const orderIds = otOrders.map((o: any) => o.order_id);
        const { data: activeOrders } = await db.from('orders')
          .select('id')
          .in('id', orderIds)
          .in('status', ['GENERADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO'])
          .limit(1);
        if (activeOrders && activeOrders.length > 0) {
          return error('No se puede cambiar el estado: la mesa tiene pedidos activos', 400);
        }
      }
    }

    const { data } = await db.from('tables').update({ status }).eq('id', path[1]).select();
    if (!data || data.length === 0) return error('Mesa no encontrada', 404);
    return json(data[0]);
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
async function recalcAndUpdateRegister(db: any, registerId: string) {
  // Try the atomic SECURITY DEFINER PG function first
  try {
    const { data, error: rpcErr } = await db.rpc('fn_recalc_register_totals', { p_register_id: registerId }) as any;
    if (!rpcErr && data && data.length > 0) {
      const [row] = data;
      const ts = Number(row.total_sales || 0);
      const mi = Number(row.total_manual_income || 0);
      const me = Number(row.total_manual_expenses || 0);
      const ec = Number(row.expected_cash || 0);
      console.log(`[recalcRegister] RPC OK | reg=${registerId} | sales=${ts} inc=${mi} exp=${me} expected=${ec}`);
      return {
        totalSales: ts,
        manualIncome: mi,
        manualExpenses: me,
        expected: ec,
      };
    }
    if (rpcErr) console.error('[recalcRegister] RPC returned error:', rpcErr);
    if (!data || data.length === 0) console.warn('[recalcRegister] RPC returned empty data, falling back');
  } catch (e: any) {
    console.error('[recalcRegister] RPC call failed, falling back:', e?.message || e);
  }

  // Fallback: inline recalculation
  console.log('[recalcRegister] Using fallback inline recalculation for reg=', registerId);
  const { data: regRow } = await db.from('cash_registers').select('initial_amount, opened_at, closed_at').eq('id', registerId).single();
  if (!regRow) {
    console.warn('[recalcRegister] No register row found for id=', registerId);
    return { totalSales: 0, manualIncome: 0, manualExpenses: 0, expected: 0 };
  }

  const { data: orders, error: ordErr, count: ordersCount } = await db.from('orders')
    .select('total, created_at', { count: 'exact' }).gte('created_at', regRow.opened_at).in('status', ACTIVE_ORDER_STATUSES);
  if (ordErr) console.error('[recalcRegister] orders query error:', ordErr);
  console.log(`[recalcRegister] Fallback orders query: count=${ordersCount}, rows=${orders?.length || 0}`);

  let st = 0;
  for (const o of orders || []) {
    if (!regRow.closed_at || o.created_at <= regRow.closed_at) st += Number(o.total || 0);
  }

  const { data: movements, error: movErr, count: movCount } = await db.from('cash_register_movements')
    .select('type, amount', { count: 'exact' }).eq('cash_register_id', registerId);
  if (movErr) console.error('[recalcRegister] movements query error:', movErr);
  console.log(`[recalcRegister] Fallback movements query: count=${movCount}, rows=${movements?.length || 0}`);

  let inc = 0, exp = 0;
  for (const m of movements || []) {
    if (m.type === 'ingreso_manual') inc += Number(m.amount || 0);
    else if (m.type === 'egreso_manual') exp += Number(m.amount || 0);
  }

  const expct = Number(regRow.initial_amount || 0) + st + inc - exp;
  const { error: updErr } = await db.from('cash_registers').update({
    total_sales: st, total_manual_income: inc, total_manual_expenses: exp, expected_cash: expct,
  }).eq('id', registerId);
  if (updErr) console.error('[recalcRegister] update error:', updErr);
  console.log(`[recalcRegister] Fallback result | reg=${registerId} | sales=${st} inc=${inc} exp=${exp} expected=${expct} | formula: ${regRow.initial_amount}+${st}+${inc}-${exp}=${expct}`);

  return { totalSales: st, manualIncome: inc, manualExpenses: exp, expected: expct };
}

async function handleCashRegister(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET' && !path[0]) {
    const { data } = await db.from('cash_registers').select('*, auth:user_id(email, profile)').order('created_at', { ascending: false }).limit(10);
    return json(data);
  }

  if (method === 'GET' && path[0] === 'debug') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { data: reg } = await db.from('cash_registers').select('*').eq('status', 'abierta').maybeSingle();
    if (!reg) return json({ open: false });

    const { data: orders } = await db.from('orders')
      .select('id, total, status, created_at')
      .gte('created_at', reg.opened_at)
      .order('created_at', { ascending: false })
      .limit(50);

    let salesCalc = 0;
    const ordersDetail: any[] = [];
    for (const o of orders || []) {
      const counted = ACTIVE_ORDER_STATUSES.includes(o.status);
      if (counted) salesCalc += Number(o.total || 0);
      ordersDetail.push({
        id: o.id, total: Number(o.total), status: o.status,
        counted, created_at: o.created_at,
      });
    }

    const { data: moves } = await db.from('cash_register_movements')
      .select('type, amount, description, created_at')
      .eq('cash_register_id', reg.id)
      .order('created_at', { ascending: false });

    let inc = 0, exp = 0;
    for (const m of moves || []) {
      if (m.type === 'ingreso_manual') inc += Number(m.amount || 0);
      else exp += Number(m.amount || 0);
    }

    const expectedCalc = Number(reg.initial_amount) + salesCalc + inc - exp;

    return json({
      open: true,
      register: { id: reg.id, initial_amount: Number(reg.initial_amount), opened_at: reg.opened_at,
        stored_total_sales: Number(reg.total_sales), stored_manual_income: Number(reg.total_manual_income),
        stored_manual_expenses: Number(reg.total_manual_expenses) },
      calculated: { sales: salesCalc, manual_income: inc, manual_expenses: exp,
        expected: expectedCalc, formula: `${Number(reg.initial_amount)} + ${salesCalc} + ${inc} - ${exp} = ${expectedCalc}` },
      orders: ordersDetail,
      movements: (moves || []).map((m: any) => ({ type: m.type, amount: Number(m.amount), description: m.description })),
    });
  }

  if (method === 'GET' && path[0] === 'current') {
    const { data: cur } = await db.from('cash_registers').select('*').eq('status', 'abierta').maybeSingle();
    if (!cur) return json(null);

    const totals = await recalcAndUpdateRegister(db, cur.id);
    console.log(`[GET /cash-register/current] reg=${cur.id} | initial=${cur.initial_amount} | sales=${totals.totalSales} | income=${totals.manualIncome} | expenses=${totals.manualExpenses} | expected=${totals.expected}`);

    return json({
      id: cur.id, user_id: cur.user_id,
      initial_amount: Number(cur.initial_amount || 0),
      total_sales: totals.totalSales,
      total_manual_expenses: totals.manualExpenses,
      total_manual_income: totals.manualIncome,
      expected_cash: totals.expected,
      counted_cash: cur.counted_cash != null ? Number(cur.counted_cash) : null,
      difference: cur.difference != null ? Number(cur.difference) : null,
      status: cur.status, opened_at: cur.opened_at,
      closed_at: cur.closed_at || null, observations: cur.observations || null,
    });
  }

  if (method === 'GET' && path[0] === 'history') {
    const sp = new URL(req.url).searchParams;
    let q = db.from('cash_registers').select('*').order('created_at', { ascending: false });
    if (sp.get('from')) q = q.gte('opened_at', sp.get('from')!);
    if (sp.get('to')) q = q.lte('opened_at', sp.get('to')!);
    if (sp.get('user_id')) q = q.eq('user_id', sp.get('user_id')!);
    const { data } = await q;
    if (!data) return json([]);

    // Recalculate totals for any open register to ensure freshness (all 4 fields)
    for (const r of data) {
      if (r.status !== 'abierta') continue;
      const totals = await recalcAndUpdateRegister(db, r.id);
      r.total_sales = totals.totalSales;
      r.total_manual_income = totals.manualIncome;
      r.total_manual_expenses = totals.manualExpenses;
      r.expected_cash = totals.expected;
    }
    }

    return json(data);
  }

  if (method === 'GET' && path[0] && path[1] === 'detail') {
    const registerId = path[0];
    const { data: reg } = await db.from('cash_registers').select('*').eq('id', registerId).single();
    if (!reg) return json(null);

    const openedAt = reg.opened_at;
    const closedAt = reg.closed_at;

    const { data: orders } = await db.from('orders')
      .select('id, total, created_at')
      .gte('created_at', openedAt)
      .in('status', ACTIVE_ORDER_STATUSES)
      .order('created_at', { ascending: false });

    let totalSales = 0;
    const orderList: any[] = [];
    for (const o of orders || []) {
      if (!closedAt || o.created_at <= closedAt) {
        totalSales += Number(o.total || 0);
        orderList.push({
          id: o.id,
          total: Number(o.total || 0),
          created_at: o.created_at,
        });
      }
    }

    const { data: movements } = await db.from('cash_register_movements')
      .select('id, type, amount, description, created_at')
      .eq('cash_register_id', registerId)
      .order('created_at', { ascending: false });

    let manualIncome = 0, manualExpenses = 0;
    const movementList: any[] = [];
    for (const m of movements || []) {
      if (m.type === 'ingreso_manual') manualIncome += Number(m.amount || 0);
      else manualExpenses += Number(m.amount || 0);
      movementList.push({
        id: m.id,
        type: m.type,
        amount: Number(m.amount || 0),
        description: m.description || '',
        created_at: m.created_at,
      });
    }

    if (reg.status === 'abierta') {
      await db.from('cash_registers').update({
        total_sales: totalSales,
        total_manual_income: manualIncome,
        total_manual_expenses: manualExpenses,
      }).eq('id', registerId);
    }

    return json({ ...reg, orders: orderList, movements: movementList });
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
    const totals = await recalcAndUpdateRegister(db, path[1]);
    const expected = totals.expected;
    const diff = Number(counted_cash) - expected;

    const { data } = await db.from('cash_registers').update({
      closed_at: new Date().toISOString(),
      total_sales: totals.totalSales,
      total_manual_income: totals.manualIncome,
      total_manual_expenses: totals.manualExpenses,
      counted_cash,
      expected_cash: expected,
      difference: diff,
      status: 'cerrada',
      observations,
    }).eq('id', path[1]).select();
    return json(data?.[0]);
  }

  if (method === 'POST' && path[0] === 'movement') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    let registerId = body.cash_register_id;
    if (!registerId) {
      const { data: reg } = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
      if (reg) registerId = reg.id;
    }
    const { data } = await db.from('cash_register_movements').insert([{ ...body, user_id: user.id, cash_register_id: registerId }]).select();
    if (registerId) {
      await recalcAndUpdateRegister(db, registerId);
    }
    return json(data?.[0], 201);
  }

  if (method === 'POST' && path[0] === 'auto-close') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const autoDaysAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: stale } = await db.from('cash_registers')
      .select('id, initial_amount, opened_at')
      .eq('status', 'abierta')
      .lte('opened_at', autoDaysAgo);

    const closedIds: string[] = [];
    for (const s of stale || []) {
      const totals = await recalcAndUpdateRegister(db, s.id);
      const expected = totals.expected;
      await db.from('cash_registers').update({
        closed_at: new Date().toISOString(),
        total_sales: totals.totalSales, total_manual_income: totals.manualIncome, total_manual_expenses: totals.manualExpenses,
        counted_cash: 0, expected_cash: expected, difference: -expected,
        status: 'cerrada', auto_closed: true,
        observations: '[CIERRE AUTOMATICO]',
      }).eq('id', s.id);

      closedIds.push(s.id);
    }

    return json({ closed: closedIds, message: `${closedIds.length} caja(s) cerrada(s) automáticamente` });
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
    if (!data) return error('Pedido no encontrado', 404);
    return json(data);
  }

  if (method === 'POST' && path[0] === 'merge-tables') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { table_ids } = await req.json();
    if (!table_ids || !Array.isArray(table_ids) || table_ids.length < 2) {
      return error('Se requieren al menos 2 mesas para unir', 400);
    }

    const { data: cashRegister } = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
    if (!cashRegister) return error('No hay caja abierta. Debe abrir caja primero.', 400);

    const { data: tables } = await db.from('tables').select('id, status, table_number').in('id', table_ids);
    if (!tables || tables.length !== table_ids.length) {
      return error('Una o más mesas no existen', 400);
    }
    const nonFree = tables.filter((t: any) => t.status !== 'libre');
    if (nonFree.length > 0) {
      return error(`Las mesas deben estar libres. No libres: ${nonFree.map((t: any) => `#${t.table_number}`).join(', ')}`, 400);
    }

    // Create empty order directly (bypasses POST /orders items check)
    const { data: order } = await db.from('orders').insert([{ table_id: table_ids[0], user_id: user.id, status: 'GENERADO' }]).select().single();
    if (!order) return error('Error al crear pedido', 500);

    const orderTablesRows = table_ids.map((tid: string) => ({ order_id: order.id, table_id: tid }));
    await db.from('order_tables').insert(orderTablesRows);
    for (const tid of table_ids) {
      await db.from('tables').update({ status: 'ocupada' }).eq('id', tid);
    }

    const tableNumbers = tables.map((t: any) => t.table_number);
    const tableMap: Record<number, string> = {};
    for (const t of tables) {
      tableMap[t.table_number] = t.id;
    }

    return json({ order_id: order.id, table_ids, table_numbers: tableNumbers, table_map: tableMap }, 201);
  }

  // POST /orders/split-bill — divide items into accounts and process payments per account
  if (method === 'POST' && path[0] === 'split-bill') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, groups, dian_result } = body;
    if (!order_id || !groups || !Array.isArray(groups) || groups.length < 2) {
      return error('Se requiere order_id y al menos 2 grupos de ítems', 400);
    }

    const { data: order } = await db.from('orders')
      .select('*, order_items(*, products(name, iva_percentage))')
      .eq('id', order_id)
      .in('status', ['GENERADO', 'EN_COLA_COCINA', 'EN_PREPARACION'])
      .single();
    if (!order) return error('Pedido no encontrado o no activo', 404);

    const allItemIds = order.order_items.map((i: any) => i.id);
    const assignedItemIds = groups.flatMap((g: any) => g.item_ids || []);
    const missingItems = assignedItemIds.filter((id: string) => !allItemIds.includes(id));
    if (missingItems.length > 0) return error('Uno o más ítems no pertenecen a este pedido', 400);

    const assignedSet = new Set(assignedItemIds);
    const unassigned = allItemIds.filter((id: string) => !assignedSet.has(id));
    if (unassigned.length > 0) return error('Todos los ítems deben estar asignados a algún grupo', 400);

    const { data: cashRegister } = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
    if (!cashRegister) return error('No hay caja abierta', 400);

    const itemMap = new Map(order.order_items.map((i: any) => [i.id, i]));
    const allPayments: any[] = [];

    for (const group of groups) {
      const { label, item_ids, payments } = group;
      if (!item_ids?.length || !payments?.length) {
        return error(`Grupo "${label || 'sin nombre'}" debe tener ítems y métodos de pago`, 400);
      }

      const groupItems = item_ids.map((id: string) => itemMap.get(id)!);
      const groupSubtotal = groupItems.reduce((s: number, i: any) => s + Number(i.unit_price) * i.quantity, 0);
      const groupIva = groupItems.reduce((s: number, i: any) => {
        const perc = Number(i.products?.iva_percentage || 19);
        return s + Number(i.unit_price) * i.quantity * (perc / 100);
      }, 0);
      const groupTotal = groupSubtotal + groupIva;

      const paymentSum = payments.reduce((s: number, p: any) => s + Number(p.amount), 0);
      if (Math.abs(paymentSum - groupTotal) > 50) {
        return error(`Grupo "${label}": los pagos suman $${paymentSum} pero el subtotal del grupo es $${groupTotal}`, 400);
      }

      for (const pmt of payments) {
        allPayments.push({
          order_id, type: pmt.type, amount: Number(pmt.amount),
          reference: pmt.reference || `split:${label}`,
          user_id: user.id,
        });
      }
    }

    // Bulk insert all split payments atomically
    const { data: insertedPayments } = await db.from('payments').insert(allPayments).select();
    const results = insertedPayments || [];

    // Only transition to kitchen if FULLY paid (not partial)
    const totalPaidSplit = groups.reduce((s: number, g: any) =>
      s + (g.payments || []).reduce((ps: number, p: any) => ps + Number(p.amount), 0), 0);
    if (totalPaidSplit >= Number(order.total) - 50) {
      await db.from('orders').update({ status: 'EN_COLA_COCINA' }).eq('id', order_id);
      await deductStockForOrder(db, order_id, user.id);
      await setOrderTablesStatus(db, order_id, 'pendiente_pago');
      const custData = {
        customer_name: body.customer_name, customer_document_type: body.customer_document_type,
        customer_document_number: body.customer_document_number, customer_email: body.customer_email,
        customer_phone: body.customer_phone, customer_address: body.customer_address,
      };
      await autoCreateInvoice(db, order_id, user.id, custData, dian_result);
    }

    return json({ groups: groups.map((g: any) => g.label), payments: results }, 201);
  }

  // Guard: only match POST /orders (not POST /orders/:id/...)
  if (method === 'POST' && !path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const reg = await db.from('cash_registers').select('id').eq('status', 'abierta').maybeSingle();
    if (!reg.data) return error('No hay caja abierta. Debe abrir caja primero.', 400);
    const body = await req.json();
    const { items, table_ids, ...orderData } = body;
    if (!items?.length) return error('El pedido debe tener al menos un item', 400);

    // Validate stock for inventory-tracked products (batch query)
    const productIds = items.map((i: any) => i.product_id);
    const { data: inventoryRows } = await db.from('inventory').select('product_id, stock_current').in('product_id', productIds);
    const stockMap = new Map<string, number>();
    for (const inv of inventoryRows || []) stockMap.set(inv.product_id, Number(inv.stock_current || 0));
    for (const item of items) {
      const stock = stockMap.get(item.product_id);
      if (stock !== undefined && stock < item.quantity) {
        const productName = item.product_id; // fallback
        return error(`Stock insuficiente: disponible ${stock}, necesita ${item.quantity}`, 400);
      }
    }

    // Create order with items
    const { data: order } = await db.from('orders').insert([{ ...orderData, user_id: user.id, status: 'GENERADO' }]).select().single();
    if (!order) return error('Error al crear pedido', 500);

    const orderItems = items.map((i: any) => ({ order_id: order.id, product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price, discount: i.discount || 0, notes: i.notes }));
    await db.from('order_items').insert(orderItems);

    // Calculate totals using each product's iva_percentage (batch query)
    const subtotal = orderItems.reduce((s: number, i: any) => s + (i.quantity * i.unit_price - i.discount), 0);
    const iva = await (async () => {
      const { data: products } = await db.from('products').select('id, iva_percentage').in('id', orderItems.map((i: any) => i.product_id));
      const ivaMap = new Map<string, number>();
      for (const p of products || []) ivaMap.set(p.id, Number(p.iva_percentage || 0));
      let totalIva = 0;
      for (const i of orderItems) {
        const itemSub = i.quantity * i.unit_price - i.discount;
        totalIva += itemSub * ((ivaMap.get(i.product_id) || 0) / 100);
      }
      return totalIva;
    })();
    const total = subtotal + iva - (orderData.discount || 0);
    await db.from('orders').update({ subtotal, iva, total }).eq('id', order.id);

    // Link table(s) and mark as ocupada
    if (body.table_ids && Array.isArray(body.table_ids) && body.table_ids.length > 0) {
      const orderTablesRows = body.table_ids.map((tid: string) => ({ order_id: order.id, table_id: tid }));
      await db.from('order_tables').insert(orderTablesRows);
      for (const tid of body.table_ids) {
        await db.from('tables').update({ status: 'ocupada' }).eq('id', tid);
      }
    } else if (order.table_id) {
      await db.from('order_tables').insert([{ order_id: order.id, table_id: order.table_id }]);
      await db.from('tables').update({ status: 'ocupada' }).eq('id', order.table_id);
    }

    const finalOrder = await db.from('orders').select('*, order_items(*, products(name))').eq('id', order.id).single();
    return json(finalOrder.data, 201);
  }

  // POST /orders/:id/add-items — add items to an existing order (e.g. after merge)
  if (method === 'POST' && path[0] && path[1] === 'add-items') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { items } = await req.json();
    if (!items?.length) return error('Se requiere al menos un item', 400);

    const { data: order } = await db.from('orders').select('*').eq('id', path[0]).single();
    if (!order) return error('Pedido no encontrado', 404);
    if (!['GENERADO', 'EN_COLA_COCINA', 'EN_PREPARACION'].includes(order.status)) {
      return error('El pedido no está activo', 400);
    }

    // Validate stock (batch query)
    const productIds = items.map((i: any) => i.product_id);
    const { data: inventoryRows } = await db.from('inventory').select('product_id, stock_current').in('product_id', productIds);
    const stockMap = new Map<string, number>();
    for (const inv of inventoryRows || []) stockMap.set(inv.product_id, Number(inv.stock_current || 0));
    for (const item of items) {
      const stock = stockMap.get(item.product_id);
      if (stock !== undefined && stock < item.quantity) {
        return error(`Stock insuficiente: disponible ${stock}, necesita ${item.quantity}`, 400);
      }
    }

    const orderItems = items.map((i: any) => ({
      order_id: order.id, product_id: i.product_id, quantity: i.quantity,
      unit_price: i.unit_price, discount: i.discount || 0, notes: i.notes,
    }));
    await db.from('order_items').insert(orderItems);

    // Recalculate totals using each product's iva_percentage (batch query)
    const allItems = await db.from('order_items').select('quantity, unit_price, discount, product_id').eq('order_id', order.id);
    const subtotal = allItems.data?.reduce((s: number, i: any) => s + (i.quantity * i.unit_price - i.discount), 0) || 0;
    const { data: products } = await db.from('products').select('id, iva_percentage').in('id', (allItems.data || []).map((i: any) => i.product_id));
    const ivaMap = new Map<string, number>();
    for (const p of products || []) ivaMap.set(p.id, Number(p.iva_percentage || 0));
    let iva = 0;
    for (const item of allItems.data || []) {
      const itemSub = item.quantity * item.unit_price - item.discount;
      iva += itemSub * ((ivaMap.get(item.product_id) || 0) / 100);
    }
    const total = subtotal + iva;
    await db.from('orders').update({ subtotal, iva, total }).eq('id', order.id);

    const finalOrder = await db.from('orders').select('*, order_items(*, products(name))').eq('id', order.id).single();
    return json(finalOrder.data, 200);
  }

  if (method === 'PUT' && path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { data } = await db.from('orders').update(body).eq('id', path[0]).select();
    if (!data || data.length === 0) return error('Pedido no encontrado', 404);
    return json(data[0]);
  }

  // Change order status
  if (method === 'PATCH' && path[0] === 'status' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { status, notes } = await req.json();
    const { data } = await db.from('orders').update({ status, notes }).eq('id', path[1]).select();
    if (!data || data.length === 0) return error('Pedido no encontrado', 404);
    return json(data[0]);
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
    const { data } = await db.from('orders').select('id, status, notes, created_at, table_id, total, tables(table_number), order_tables(table_id, tables(table_number)), order_items(id, product_id, quantity, notes, status, products(name))')
      .in('status', ['EN_COLA_COCINA', 'EN_PREPARACION']).order('created_at');
    return json(data);
  }

  if (method === 'GET' && path[0] === 'ready') {
    const { data } = await db.from('orders').select('id, status, notes, created_at, table_id, total, tables(table_number), order_tables(table_id, tables(table_number)), order_items(id, product_id, quantity, notes, status, products(name))')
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

    // Verify all order items are ready before marking the order as ready
    const { data: orderItems } = await db.from('order_items').select('id, status').eq('order_id', path[1]);
    const itemsWithStatus = (orderItems || []).filter((i: any) => i.status !== null && i.status !== undefined);
    if (itemsWithStatus.length > 0) {
      const notReady = itemsWithStatus.filter((i: any) => i.status !== 'listo');
      if (notReady.length > 0) {
        return error(`${notReady.length} ítem(s) aún no están listos. Marque todos los ítems como listos primero.`, 400);
      }
    }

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
    const r = requireRole(user, ['cocinero', 'gerente']);
    if (r) return r;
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

  // Mixed/split payments: process multiple payment methods for one order atomically
  if (method === 'POST' && path[0] === 'mixed') {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, splits, dian_result } = body;
    if (!order_id || !splits?.length) return error('Se requiere order_id y al menos un split de pago', 400);

    const { data: order } = await db.from('orders').select('total, status').eq('id', order_id).single();
    if (!order) return error('Pedido no encontrado', 404);

    const { data: existing } = await db.from('payments').select('amount').eq('order_id', order_id);
    const paidSoFar = existing?.reduce((s: number, p: any) => s + Number(p.amount), 0) || 0;
    const splitTotal = splits.reduce((s: number, sp: any) => s + Number(sp.amount), 0);
    const orderTotal = Number(order.total);
    const remaining = orderTotal - paidSoFar;

    // Calculate change if overpaid, cap payment at remaining
    let change = 0;
    let cappedSplits = splits;
    if (paidSoFar + splitTotal > orderTotal) {
      const excess = (paidSoFar + splitTotal) - orderTotal;
      change = excess;
      // Scale down splits proportionally to match remaining
      const factor = remaining / splitTotal;
      cappedSplits = splits.map((sp: any) => ({
        ...sp,
        amount: Math.round(Number(sp.amount) * factor),
      }));
      // Adjust rounding difference on the last split
      const cappedTotal = cappedSplits.reduce((s: number, sp: any) => s + Number(sp.amount), 0);
      const diff = remaining - cappedTotal;
      if (diff !== 0 && cappedSplits.length > 0) {
        cappedSplits[cappedSplits.length - 1].amount = Number(cappedSplits[cappedSplits.length - 1].amount) + diff;
      }
    }

    const created: any[] = [];
    for (const split of cappedSplits) {
      if (Number(split.amount) <= 0) continue;
      const { data: payment } = await db.from('payments').insert([{
        order_id, type: split.type, amount: Number(split.amount),
        reference: split.reference || null, user_id: user.id,
      }]).select().single();
      if (payment) created.push(payment);
    }

    const newPaid = paidSoFar + cappedSplits.reduce((s: number, sp: any) => s + Number(sp.amount), 0);
    if (newPaid >= orderTotal) {
      await db.from('orders').update({ status: 'EN_COLA_COCINA' }).eq('id', order_id);
      await deductStockForOrder(db, order_id, user.id);
      await setOrderTablesStatus(db, order_id, 'pendiente_pago');
      const customerData = {
        customer_name: body.customer_name, customer_document_type: body.customer_document_type,
        customer_document_number: body.customer_document_number, customer_email: body.customer_email,
        customer_phone: body.customer_phone, customer_address: body.customer_address,
      };
      await autoCreateInvoice(db, order_id, user.id, customerData, dian_result);
    }

    // Force register update: trigger handles the atomic increment on DB,
    // recalcAndUpdateRegister does full reconciliation as safety net
    console.log('[Payments-mixed] Processing payment, attempting register update...')
    let recalcOk = false
    try {
      const { data: r } = await db.from('cash_registers').select('id, total_sales, expected_cash').eq('status', 'abierta').maybeSingle();
      if (r) {
        const beforeSales = Number(r.total_sales || 0)
        const beforeExpected = Number(r.expected_cash || 0)
        const totals = await recalcAndUpdateRegister(db, r.id)
        console.log(`[Payments-mixed] Register updated: sales ${beforeSales}→${totals.totalSales} | expected ${beforeExpected}→${totals.expected} | paid=${cappedSplits.reduce((s: number, sp: any) => s + Number(sp.amount), 0)}`)
        recalcOk = true
      } else {
        console.warn('[Payments-mixed] No open register found for update')
      }
    } catch (e: any) {
      console.error('[Payments-mixed] Register update failed (trigger should have handled it):', e.message || e)
    }

    return json({ payments: created, change }, 201);
  }

  // Single payment
  if (method === 'POST' && !path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, type, amount, reference, dian_result } = body;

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
      await db.from('orders').update({ status: 'EN_COLA_COCINA' }).eq('id', order_id);
      await deductStockForOrder(db, order_id, user.id);
      await setOrderTablesStatus(db, order_id, 'pendiente_pago');
      const customerData = {
        customer_name: body.customer_name, customer_document_type: body.customer_document_type,
        customer_document_number: body.customer_document_number, customer_email: body.customer_email,
        customer_phone: body.customer_phone, customer_address: body.customer_address,
      };
      await autoCreateInvoice(db, order_id, user.id, customerData, dian_result);
    }

    // Force register update: trigger handles the atomic increment on DB,
    // recalcAndUpdateRegister does full reconciliation as safety net
    console.log('[Payments-single] Processing payment, attempting register update...')
    try {
      const { data: r } = await db.from('cash_registers').select('id, total_sales, expected_cash').eq('status', 'abierta').maybeSingle();
      if (r) {
        const beforeSales = Number(r.total_sales || 0)
        const beforeExpected = Number(r.expected_cash || 0)
        const totals = await recalcAndUpdateRegister(db, r.id)
        console.log(`[Payments-single] Register updated: sales ${beforeSales}→${totals.totalSales} | expected ${beforeExpected}→${totals.expected} | paid=${amount}`)
      } else {
        console.warn('[Payments-single] No open register found for update')
      }
    } catch (e: any) {
      console.error('[Payments-single] Register update failed (trigger should have handled it):', e.message || e)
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
    const sp = new URL(req.url).searchParams;
    const page = parseInt(sp.get('page') || '1');
    // If order_id filter is provided, return directly without pagination
    if (sp.get('order_id')) {
      const { data } = await db.from('invoices').select('*, orders(table_id, tables(table_number))')
        .eq('order_id', sp.get('order_id')).maybeSingle();
      return json(data);
    }

    // Sorting
    const sortBy = sp.get('sort_by') || 'created_at';
    const sortOrder = sp.get('sort_order') || 'desc';
    const allowedSorts = ['created_at', 'invoice_number', 'total', 'customer_name', 'status', 'iva_total'];
    const safeSort = allowedSorts.includes(sortBy) ? sortBy : 'created_at';
    const safeOrder = sortOrder === 'asc' ? { ascending: true } : { ascending: false };

    const pageSize = parseInt(sp.get('pageSize') || '10');
    const { from, to } = paginate(page, pageSize);

    // Build base select with relations (specific columns for list view)
    const invoiceCols = 'id, invoice_number, status, total, subtotal, iva_total, customer_name, customer_document_type, customer_document_number, created_at';
    let query = db.from('invoices').select(`${invoiceCols}, orders(table_id, tables(table_number))`, { count: 'exact' });

    // Filters
    const statusFilter = sp.get('status');
    if (statusFilter && statusFilter !== 'todas') {
      query = query.eq('status', statusFilter);
    }

    const searchQ = sp.get('search');
    if (searchQ) {
      query = query.or(`invoice_number.ilike.%${searchQ}%,customer_name.ilike.%${searchQ}%,customer_document_number.ilike.%${searchQ}%`);
    }

    const { data, count } = await query
      .range(from, to)
      .order(safeSort, safeOrder);

    return json({ data, count, page, pageSize });
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('invoices').select('*, invoice_items(*, products(name)), credit_notes(*)').eq('id', path[0]).single();
    if (!data) return error('Factura no encontrada', 404);
    return json(data);
  }

  // Credit note and resend-email must be checked before the general POST /invoices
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
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { data: invoice } = await db.from('invoices').select('invoice_number, customer_email').eq('id', path[1]).single();
    if (!invoice) return error('Factura no encontrada', 404);
    console.log(`[EMAIL] Reenvío factura ${invoice.invoice_number} a ${invoice.customer_email}`);
    await db.from('invoices').update({ email_sent: true, sent_at: new Date().toISOString() }).eq('id', path[1]);
    return json({ success: true, message: 'Factura reenviada' });
  }

  if (method === 'POST' && path[0] === 'send-to-dian' && path[1]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const { data: invoice } = await db.from('invoices').select('*, invoice_items(*, products(name, iva_percentage))').eq('id', path[1]).single();
    if (!invoice) return error('Factura no encontrada', 404);
    if (!hasCustomerInvoiceData(invoice)) return error('La factura no tiene datos del cliente completos', 400);

    const items = invoice.invoice_items || [];
    const { data: payments } = await db.from('payments').select('type').eq('order_id', invoice.order_id).limit(1);
    const dianResult = await callDianBackend(buildDianPayload(items, invoice, payments as any[]));

    if (!dianResult) return error('No se pudo conectar con el servicio de facturación electrónica', 502);

    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(dianResult.cufe)}`;
    const newStatus = dianResult.estado_dian === 'VALIDADA' ? 'emitida' : 'rechazada';
    const newExternalStatus = dianResult.estado_dian === 'VALIDADA' ? 'validada' : 'rechazada';

    await db.from('invoices').update({
      invoice_number: dianResult.numero_factura,
      cufe: dianResult.cufe,
      track_id: dianResult.track_id || invoice.track_id,
      qr_code: qr,
      status: newStatus,
      external_status: newExternalStatus,
      mensaje_dian: dianResult.mensaje_dian,
    }).eq('id', path[1]);

    const { data: updated } = await db.from('invoices').select('*, invoice_items(*, products(name))').eq('id', path[1]).single();
    return json(updated);
  }

  if (method === 'POST' && !path[0]) {
    const r = requireRole(user, ['gerente', 'cajero']);
    if (r) return r;
    const body = await req.json();
    const { order_id, ...customer } = body;

    const { data: order } = await db.from('orders').select('*, order_items(*, products(*))').eq('id', order_id).single();
    if (!order) return error('Pedido no encontrado', 404);
    if (order.status !== 'PAGADO' && order.status !== 'FINALIZADO') return error('El pedido debe estar pagado', 400);

    const items = order.order_items || [];
    const { data: config } = await db.from('restaurant_config').select('resolution_number, resolution_date, resolution_start, resolution_end, invoice_prefix').maybeSingle();
    const calc = calculateInvoiceDetails(items, config);

    let dianResult: DianBackendResponse | null = null;
    const { data: payments } = await db.from('payments').select('type').eq('order_id', order_id).limit(1);

    if (hasCustomerInvoiceData(customer)) {
      dianResult = await callDianBackend(buildDianPayload(items, customer, payments as any[]));
    }

    let invoiceNumber = calc.invoiceNum;
    let cufe = calc.cufe;
    let trackId = calc.trackId;
    let qr = calc.qr;
    let status = 'emitida';
    let externalStatus = 'pendiente';
    let dianMsg: string | null = null;

    if (dianResult) {
      invoiceNumber = dianResult.numero_factura;
      cufe = dianResult.cufe;
      trackId = dianResult.track_id || calc.trackId;
      qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(dianResult.cufe)}`;
      externalStatus = dianResult.estado_dian === 'VALIDADA' ? 'validada' : 'rechazada';
      status = dianResult.estado_dian === 'VALIDADA' ? 'emitida' : 'rechazada';
      dianMsg = dianResult.mensaje_dian;
    } else if (hasCustomerInvoiceData(customer)) {
      status = 'pendiente';
    }

    const invoiceData: Record<string, any> = {
      order_id, invoice_number: invoiceNumber, status, external_status: externalStatus,
      customer_name: customer.customer_name, customer_document_type: customer.customer_document_type,
      customer_document_number: customer.customer_document_number, customer_email: customer.customer_email,
      customer_phone: customer.customer_phone, customer_address: customer.customer_address,
      subtotal: calc.subtotal, total: calc.totalNeto, iva_total: calc.ivaTotal,
      impoconsumo_total: calc.impoconsumo, impuesto_bolsas_total: calc.bagTax,
      total_neto: calc.totalNeto, total_lineas: calc.totalLineas,
      cufe, qr_code: qr, track_id: trackId,
      resolucion_dian: config?.resolution_number || null,
      fecha_resolucion: config?.resolution_date || null,
      rango_desde: config?.resolution_start || null,
      rango_hasta: config?.resolution_end || null,
    };
    if (dianMsg) invoiceData.mensaje_dian = dianMsg;

    const { data: invoice } = await db.from('invoices').insert([invoiceData]).select().single();
    if (!invoice) return error('Error al crear factura', 500);

    for (const item of order.order_items || []) {
      await db.from('invoice_items').insert([{
        invoice_id: invoice.id, product_id: item.product_id,
        description: item.products?.name, quantity: item.quantity,
        unit_price: Number(item.unit_price), iva_percentage: item.products?.iva_percentage || 19,
        iva_amount: Number(item.unit_price) * item.quantity * (Number(item.products?.iva_percentage || 19) / 100),
        subtotal: Number(item.unit_price) * item.quantity,
      }]);
    }

    console.log(`[EMAIL] Factura ${invoiceNumber} enviada a ${customer.customer_email || 'N/A'}`);
    await db.from('invoices').update({ email_sent: true, sent_at: new Date().toISOString() }).eq('id', invoice.id);

    const { data: finalInvoice } = await db.from('invoices').select('*, invoice_items(*, products(name))').eq('id', invoice.id).single();
    return json(finalInvoice, 201);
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
    const { data } = await db.from('inventory').select('*, products(name, code)');
    const low = (data || []).filter((i: any) => Number(i.stock_current) <= Number(i.stock_minimum));
    return json(low);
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

  if (method === 'GET' && !path[0]) {
    const { data } = await db.from('suppliers').select('*').order('name');
    return json(data);
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('suppliers').select('*').eq('id', path[0]).single();
    if (!data) return error('Proveedor no encontrado', 404);
    return json(data);
  }

  if (method === 'POST') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    if (!body.name || !String(body.name).trim()) return error('El nombre del proveedor es requerido', 400);
    const { data } = await db.from('suppliers').insert([{ ...body, name: body.name.trim() }]).select();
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
      .in('status', ACTIVE_ORDER_STATUSES);
    const total = orders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;
    return json({ orders, total, count: orders?.length || 0, from, to });
  }

  if (method === 'GET' && path[0] === 'by-cashier') {
    const { data } = await db.from('orders')
      .select('user_id, total, created_at')
      .gte('created_at', from).lte('created_at', to)
      .in('status', ACTIVE_ORDER_STATUSES);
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
    const { data } = await db.from('inventory').select('*, products(name, code)');
    const low = (data || []).filter((i: any) => Number(i.stock_current) <= Number(i.stock_minimum));
    return json(low);
  }

  if (method === 'GET' && path[0] === 'profit') {
    const [ordersRes, movementsRes, expensesRes] = await Promise.all([
      db.from('orders').select('total').gte('created_at', from).lte('created_at', to).in('status', ACTIVE_ORDER_STATUSES),
      db.from('inventory_movements').select('quantity, inventory(cost)').eq('type', 'venta').gte('created_at', from).lte('created_at', to),
      db.from('cash_register_movements').select('amount').eq('type', 'egreso_manual').gte('created_at', from).lte('created_at', to),
    ]);
    const orders = ordersRes.data;
    const movements = movementsRes.data;
    const expenses = expensesRes.data;

    const totalSales = orders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;
    const costOfSales = movements?.reduce((s: number, m: any) => s + (m.quantity * Number(m.inventory?.cost || 0)), 0) || 0;
    const grossProfit = totalSales - costOfSales;
    const totalExpenses = expenses?.reduce((s: number, e: any) => s + Number(e.amount), 0) || 0;
    const netProfit = grossProfit - totalExpenses;

    return json({ totalSales, costOfSales, grossProfit, totalExpenses, netProfit });
  }

  if (method === 'GET' && path[0] === 'export' && path[1] === 'csv') {
    const { data: orders } = await db.from('orders')
      .select('id, total, iva, status, created_at, tables(table_number)')
      .gte('created_at', from).lte('created_at', to);
    const rows = ['ID,Total,IVA,Estado,Mesa,Fecha'];
    for (const o of orders || []) {
      rows.push(`${o.id},${o.total},${o.iva},${o.status},${(o as any).tables?.table_number || ''},${o.created_at}`);
    }
    const csv = rows.join('\n');
    return new Response(csv, {
      headers: { ...corsHeaders(req.headers.get('origin')), 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename=reporte.csv' },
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

  if (method === 'GET' && !path[0]) {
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
  if (method !== 'GET') return error('Método no permitido', 405);
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const r = requireRole(user, ['gerente']);
  if (r) return r;

  const sp = new URL(req.url).searchParams;
  const page = parseInt(sp.get('page') || '1');
  const pageSize = parseInt(sp.get('pageSize') || '50');
  const { from, to } = paginate(page, pageSize);
  let q = db.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (sp.get('entity')) q = (q as any).eq('entity', sp.get('entity'));
  if (sp.get('user_id')) q = (q as any).eq('user_id', sp.get('user_id'));
  if (sp.get('from')) q = (q as any).gte('created_at', sp.get('from'));
  if (sp.get('to')) q = (q as any).lte('created_at', sp.get('to'));
  const { data, count } = await (q as any).range(from, to);
  return json({ data, count, page, pageSize });
}

// ============================================================
// USERS HANDLER
// ============================================================
async function handleUsers(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const r = requireRole(user, ['gerente']);
  if (r) return r;
  const db = client.database;

  if (method === 'GET') {
    // Try auth_users view first, then fallback
    let profiles: any[] = [];
    try {
      const { data } = await db.from('auth_users').select('id, email, profile, created_at');
      profiles = data || [];
    } catch {
      // Fallback: query auth.users directly via SQL RPC
      try {
        const { data } = await db.rpc('get_auth_users' as any);
        profiles = (data || []) as any[];
      } catch {
        profiles = [];
      }
    }
    const users = profiles.map((p: any) => ({
      id: p.id,
      email: p.email,
      name: p.profile?.name || '',
      role: p.profile?.role || 'cajero',
      active: p.profile?.active !== false,
      created_at: p.created_at,
    }));
    return json(users);
  }

  if (method === 'POST') {
    const { email, password, name, role } = await req.json();
    if (!email || !password) return error('Email y contraseña requeridos', 400);

    try {
      const { data: newUser, error: signUpError } = await client.auth.signUp({ email, password, name });
      if (signUpError) return error(signUpError.message || 'Error al crear usuario', 400);
      if (!newUser?.user) return error('Error al crear usuario', 500);

      await client.auth.setProfile({ role });

      return json({ id: newUser.user.id, email: newUser.user.email, name, role }, 201);
    } catch (e: any) {
      return error(e.message || 'Error al crear usuario', 400);
    }
  }

  if (method === 'PUT' && path[0]) {
    const { name, role, active, password } = await req.json();
    const updates: Record<string, any> = {};
    if (name !== undefined) updates.name = name;
    if (role !== undefined) updates.role = role;
    if (active !== undefined) updates.active = active;

    try {
      const { data: current } = await db.from('auth_users').select('profile').eq('id', path[0]).maybeSingle();
      if (current) {
        const mergedProfile = { ...(current as any).profile, ...updates };
        await db.from('auth_users').update({ profile: mergedProfile }).eq('id', path[0]);
      }
    } catch {
      try {
        await client.auth.setProfile({ id: path[0], ...updates });
      } catch {
        console.error('Could not update user profile');
      }
    }

    if (password) {
      try {
        const adminClient = createClient({ baseUrl: BASE_URL, apiKey: API_KEY });
        await adminClient.auth.admin.updateUserById(path[0], { password });
      } catch (e: any) {
        return error(e.message || 'Error al cambiar la contraseña', 400);
      }
    }

    return json({ id: path[0], ...updates, passwordChanged: !!password, success: true });
  }

  if (method === 'DELETE' && path[0]) {
    try {
      const adminClient = createClient({ baseUrl: BASE_URL, apiKey: API_KEY });
      await adminClient.auth.admin.deleteUser(path[0]);
      return json({ success: true });
    } catch (e: any) {
      return error(e.message || 'Error al eliminar usuario', 400);
    }
  }

  return error('Método no permitido', 405);
}

// ============================================================
// CONFIG HANDLER
// ============================================================
async function handleConfig(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;

  if (method === 'GET') {
    const { data } = await db.from('restaurant_config').select('*').maybeSingle();
    return json(data || {});
  }

  if (method === 'PUT') {
    const r = requireRole(user, ['gerente']);
    if (r) return r;
    const body = await req.json();
    const existing = await db.from('restaurant_config').select('id').maybeSingle();
    if (existing.data) {
      const { data } = await db.from('restaurant_config').update(body).eq('id', existing.data.id).select();
      return json(data?.[0]);
    } else {
      const { data } = await db.from('restaurant_config').insert([body]).select();
      return json(data?.[0], 201);
    }
  }

  return error('Método no permitido', 405);
}

// ============================================================
// RECIPES HANDLER
// ============================================================
async function handleRecipes(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const db = client.database;
  const r = requireRole(user, ['gerente']);
  if (r) return r;

  if (method === 'GET' && !path[0]) {
    const { data } = await db.from('recipe_ingredients')
      .select('*, products(name, code), inventory(id, stock_current, unit_of_measure, products(name))')
      .order('created_at');
    return json(data);
  }

  if (method === 'GET' && path[0]) {
    const { data } = await db.from('recipe_ingredients')
      .select('*, products(name), inventory(stock_current, unit_of_measure)')
      .eq('product_id', path[0]);
    return json(data);
  }

  if (method === 'POST') {
    const body = await req.json();
    const { data } = await db.from('recipe_ingredients').insert([body]).select();
    return json(data?.[0], 201);
  }

  if (method === 'PUT' && path[0]) {
    const body = await req.json();
    const { data } = await db.from('recipe_ingredients').update(body).eq('id', path[0]).select();
    return json(data?.[0]);
  }

  if (method === 'DELETE' && path[0]) {
    await db.from('recipe_ingredients').delete().eq('id', path[0]);
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// DASHBOARD HANDLER
// ============================================================
async function handleDashboard(req: Request, method: string, path: string[]): Promise<Response> {
  if (method !== 'GET') return error('Método no permitido', 405);
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const r = requireRole(user, ['gerente']);
  if (r) return r;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  // Determine target date (default today)
  const dateParam = sp.get('date');
  const targetDate = dateParam ? new Date(dateParam) : new Date();
  const todayStart = new Date(targetDate); todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(targetDate); todayEnd.setHours(23, 59, 59, 999);
  const from = todayStart.toISOString();
  const to = todayEnd.toISOString();

  // Previous day for trend comparison
  const prevStart = new Date(todayStart); prevStart.setDate(prevStart.getDate() - 1);
  const prevEnd = new Date(todayStart); prevEnd.setMilliseconds(-1);
  const prevFrom = prevStart.toISOString();
  const prevTo = prevEnd.toISOString();

  // Run ALL independent queries in parallel (10 → 1 round-trip)
  const [
    todayOrdersRes,
    prevOrdersRes,
    todayExpensesRes,
    prevExpensesRes,
    todayIncomeRes,
    paymentsRes,
    tablesRes,
    allInventoryRes,
    pendingInvoicesRes,
    openRegsRes,
  ] = await Promise.all([
    db.from('orders').select('total, iva, status, created_at').gte('created_at', from).lte('created_at', to).in('status', ACTIVE_ORDER_STATUSES),
    db.from('orders').select('total').gte('created_at', prevFrom).lte('created_at', prevTo).in('status', ACTIVE_ORDER_STATUSES),
    db.from('cash_register_movements').select('amount').eq('type', 'egreso_manual').gte('created_at', from).lte('created_at', to),
    db.from('cash_register_movements').select('amount').eq('type', 'egreso_manual').gte('created_at', prevFrom).lte('created_at', prevTo),
    db.from('cash_register_movements').select('amount').eq('type', 'ingreso_manual').gte('created_at', from).lte('created_at', to),
    db.from('payments').select('type, amount').gte('created_at', from).lte('created_at', to),
    db.from('tables').select('status'),
    db.from('inventory').select('*, products(name, code)'),
    db.from('invoices').select('id, invoice_number, status, total').in('status', ['pendiente', 'rechazada']),
    db.from('cash_registers').select('id, opened_at').eq('status', 'abierta'),
  ]);

  const todayOrders = todayOrdersRes.data;
  const prevOrders = prevOrdersRes.data;
  const todayExpenses = todayExpensesRes.data;
  const prevExpenses = prevExpensesRes.data;
  const todayIncome = todayIncomeRes.data;
  const payments = paymentsRes.data;
  const tables = tablesRes.data;
  const allInventory = allInventoryRes.data;
  const pendingInvoices = pendingInvoicesRes.data;
  const openRegs = openRegsRes.data;

  // --- Compute aggregations (fast, in-memory) ---
  const totalSales = todayOrders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;
  const orderCount = todayOrders?.length || 0;
  const avgTicket = orderCount > 0 ? totalSales / orderCount : 0;

  const prevSales = prevOrders?.reduce((s: number, o: any) => s + Number(o.total), 0) || 0;
  const prevOrderCount = prevOrders?.length || 0;
  const prevAvgTicket = prevOrderCount > 0 ? prevSales / prevOrderCount : 0;

  const totalExpenses = todayExpenses?.reduce((s: number, e: any) => s + Number(e.amount), 0) || 0;
  const prevTotalExpenses = prevExpenses?.reduce((s: number, e: any) => s + Number(e.amount), 0) || 0;
  const totalManualIncome = todayIncome?.reduce((s: number, i: any) => s + Number(i.amount), 0) || 0;

  const paymentBreakdown = { cash: 0, card: 0, transfer: 0, other: 0 };
  for (const p of payments || []) {
    if (p.type === 'efectivo') paymentBreakdown.cash += Number(p.amount);
    else if (p.type === 'tarjeta_debito' || p.type === 'tarjeta_credito') paymentBreakdown.card += Number(p.amount);
    else if (p.type === 'transferencia') paymentBreakdown.transfer += Number(p.amount);
    else paymentBreakdown.other += Number(p.amount);
  }

  const freeTables = tables?.filter((t: any) => t.status === 'libre').length || 0;
  const occupiedTables = tables?.filter((t: any) => t.status === 'ocupada' || t.status === 'pendiente_pago').length || 0;
  const lowStock = (allInventory || []).filter((i: any) => Number(i.stock_current) <= Number(i.stock_minimum));
  const openRegisters = openRegs?.length || 0;
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const openRegistersStale = openRegs?.filter((r: any) => r.opened_at < oneDayAgo).length || 0;

  const trendPct = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  };

  const trends = {
    sales: { current: totalSales, previous: prevSales, change_pct: trendPct(totalSales, prevSales), direction: totalSales >= prevSales ? 'up' : 'down' },
    orders: { current: orderCount, previous: prevOrderCount, change_pct: trendPct(orderCount, prevOrderCount), direction: orderCount >= prevOrderCount ? 'up' : 'down' },
    expenses: { current: totalExpenses, previous: prevTotalExpenses, change_pct: trendPct(totalExpenses, prevTotalExpenses), direction: totalExpenses <= prevTotalExpenses ? 'up' : 'down' },
    avgTicket: { current: avgTicket, previous: prevAvgTicket, change_pct: trendPct(avgTicket, prevAvgTicket), direction: avgTicket >= prevAvgTicket ? 'up' : 'down' },
  };

  // --- Hourly sales from already-fetched todayOrders ---
  const hourlyMap: Record<string, { hour: number; total: number; order_count: number; avg_ticket: number }> = {};
  for (let h = 0; h < 24; h++) hourlyMap[String(h)] = { hour: h, total: 0, order_count: 0, avg_ticket: 0 };
  const orderHours = new Map<string, number[]>();
  for (const o of todayOrders || []) {
    const h = new Date((o as any).created_at || from).getHours();
    hourlyMap[String(h)].total += Number(o.total);
    hourlyMap[String(h)].order_count += 1;
    if (!orderHours.has(String(h))) orderHours.set(String(h), []);
    orderHours.get(String(h))!.push(Number(o.total));
  }
  for (const [h, totals] of orderHours) {
    hourlyMap[h].avg_ticket = totals.length > 0 ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;
  }
  const hourlySales = Object.values(hourlyMap).map((x) => ({
    id: `${targetDate.toISOString().split('T')[0]}-${x.hour}`,
    hour: x.hour,
    sales_date: targetDate.toISOString().split('T')[0],
    total: x.total,
    order_count: x.order_count,
    avg_ticket: x.avg_ticket,
  }));

  // --- Daily summary refresh (fire-and-forget, no dependency) ---
  db.rpc('refresh_analytics_daily_summary' as any, { p_date: targetDate.toISOString().split('T')[0] }).catch(() => {});

  return json({
    totalSales,
    orderCount,
    totalExpenses,
    totalManualIncome,
    freeTables,
    occupiedTables,
    totalTables: tables?.length || 0,
    lowStock: lowStock || [],
    pendingInvoices: pendingInvoices || [],
    from,
    to,
    trends,
    paymentBreakdown,
    hourlySales,
    openRegisters,
    openRegistersStale,
  });
}

// ============================================================
// ANALYTICS HANDLER
// ============================================================
async function handleAnalytics(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const r = requireRole(user, ['gerente']);
  if (r) return r;
  const db = client.database;
  const sp = new URL(req.url).searchParams;

  // GET /analytics/daily?date=YYYY-MM-DD
  if (method === 'GET' && path[0] === 'daily') {
    const date = sp.get('date') || new Date().toISOString().split('T')[0];
    const { data } = await db.from('analytics_daily_summary').select('*').eq('summary_date', date).maybeSingle();
    return json(data || null);
  }

  // GET /analytics/range?from=YYYY-MM-DD&to=YYYY-MM-DD
  if (method === 'GET' && path[0] === 'range') {
    const from = sp.get('from');
    const to = sp.get('to');
    if (!from || !to) return error('from y to requeridos', 400);
    const { data } = await db.from('analytics_daily_summary').select('*').gte('summary_date', from).lte('summary_date', to).order('summary_date', { ascending: true });
    return json(data || []);
  }

  // GET /analytics/hourly?date=YYYY-MM-DD
  if (method === 'GET' && path[0] === 'hourly') {
    const date = sp.get('date') || new Date().toISOString().split('T')[0];
    const { data } = await db.from('analytics_hourly_sales').select('*').eq('sales_date', date).order('hour', { ascending: true });
    return json(data || []);
  }

  // POST /analytics/refresh?date=YYYY-MM-DD
  if (method === 'POST' && path[0] === 'refresh') {
    const date = sp.get('date') || new Date().toISOString().split('T')[0];
    await db.rpc('refresh_analytics_daily_summary' as any, { p_date: date });
    return json({ success: true });
  }

  return error('Método no permitido', 405);
}

// ============================================================
// MAINTENANCE HANDLER (run SQL migrations)
// ============================================================
async function handleMaintenance(req: Request, method: string, path: string[]): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { user } = auth;
  if (user.role !== 'gerente') return error('Solo administradores', 403);

  if (method === 'POST' && path[0] === 'migrate-recalc') {
    const adminClient = createClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    const sql = `
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role LANGUAGE SQL STABLE SECURITY DEFINER
AS $$ SELECT COALESCE((profile->>'role')::user_role, 'cajero'::user_role) FROM auth.users WHERE id = auth.uid(); $$;

CREATE OR REPLACE FUNCTION fn_recalc_register_totals(p_register_id UUID)
RETURNS TABLE(total_sales numeric, total_manual_income numeric, total_manual_expenses numeric, expected_cash numeric)
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_opened_at TIMESTAMPTZ; v_closed_at TIMESTAMPTZ;
  v_initial_amount DECIMAL(12,2); v_s DECIMAL(12,2) := 0;
  v_i DECIMAL(12,2) := 0; v_e DECIMAL(12,2) := 0; v_x DECIMAL(12,2) := 0;
BEGIN
  SELECT opened_at, closed_at, initial_amount INTO v_opened_at, v_closed_at, v_initial_amount FROM cash_registers WHERE id = p_register_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT COALESCE(SUM(o.total), 0) INTO v_s FROM orders o
    WHERE o.created_at >= v_opened_at AND (v_closed_at IS NULL OR o.created_at <= v_closed_at)
    AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO');
  SELECT COALESCE(SUM(m.amount), 0) INTO v_i FROM cash_register_movements m
    WHERE m.cash_register_id = p_register_id AND m.type = 'ingreso_manual';
  SELECT COALESCE(SUM(m.amount), 0) INTO v_e FROM cash_register_movements m
    WHERE m.cash_register_id = p_register_id AND m.type = 'egreso_manual';
  v_x := COALESCE(v_initial_amount,0) + v_s + v_i - v_e;
  UPDATE cash_registers SET total_sales=v_s, total_manual_income=v_i, total_manual_expenses=v_e, expected_cash=v_x WHERE id = p_register_id;
  RETURN QUERY SELECT v_s, v_i, v_e, v_x;
END; $$;
`.trim();

    try {
      const { error: sqlErr } = await (adminClient as any).sql(sql);
      if (sqlErr) return error(`SQL error: ${sqlErr.message || sqlErr}`, 500);
      return json({ success: true, message: 'fn_recalc_register_totals y get_user_role creadas' });
    } catch (e: any) {
      return error(`No se pudo ejecutar SQL automáticamente. Copie y pegue manualmente el contenido de migrations/20260614000000_recalc_register_totals.sql en el SQL Editor del panel InsForge. Error: ${e.message || e}`, 500);
    }
  }

  return error('Método no permitido', 405);
}


