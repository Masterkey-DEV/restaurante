# RestoPro - Sistema de Gestión de Restaurante

Sistema full-stack para administración de restaurantes con API REST, autenticación JWT, base de datos PostgreSQL, validaciones, logs y manejo de excepciones.

## Stack

- **Frontend:** Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui
- **Backend:** InsForge Edge Functions (Deno/TypeScript) con arquitectura por capas
- **Base de datos:** PostgreSQL administrado por InsForge
- **Autenticación:** JWT mediante InsForge Auth
- **Desktop:** Tauri v2 (opcional)

## Arquitectura

```
Controller (ruteo HTTP)
    ↓
Service (lógica de negocio)
    ↓
Repository (acceso a datos via InsForge SDK)
    ↓
PostgreSQL (RLS policies + triggers + funciones)
```

### Módulos implementados

| Módulo | Endpoints | Roles |
|--------|-----------|-------|
| Auth | login, me, profile | Todos |
| Categorías | CRUD completo | Gerente |
| Productos | CRUD + búsqueda + filtros | Gerente |
| Mesas | CRUD + cambio de estado | Gerente (CRUD), Cajero (estado) |
| Caja | apertura, cierre, movimientos | Gerente, Cajero |
| Pedidos | crear, listar, cambiar estado | Gerente, Cajero |
| Cocina | cola, listos, aceptar, marcar listo, incidencias | Cocinero, Gerente |
| Pagos | registrar, pagos mixtos | Gerente, Cajero |
| Facturación | emitir, nota crédito, reenvío email | Gerente, Cajero |
| Inventario | stock, movimientos, alertas stock bajo | Gerente |
| Proveedores | CRUD | Gerente |
| Reportes | ventas, por cajero, top productos, rentabilidad, export CSV | Gerente |
| Notificaciones | listar, marcar leídas | Todos |
| Auditoría | consulta de cambios | Gerente |

### Roles

- **Gerente**: acceso total (CRUD en todos los módulos, reportes, auditoría)
- **Cajero**: caja, ventas, pagos, facturación
- **Cocinero**: solo cocina (ver cola, preparar, marcar listo)

## Requisitos

- Node.js 20+
- npm/pnpm/bun

## Instalación

```bash
# Instalar dependencias
npm install

# Iniciar entorno de desarrollo
npm run dev
```

## Configuración

Crear `.env.local` con:

```env
NEXT_PUBLIC_INSFORGE_BASE_URL=https://n89dh6y6.us-east.insforge.app
NEXT_PUBLIC_API_URL=https://n89dh6y6.functions.insforge.app/api
```

## Usuarios de prueba

| Rol | Email | Contraseña |
|-----|-------|-----------|
| Gerente | admin@restaurante.com | admin123 |
| Cajero | cajero@restaurante.com | cajero123 |
| Cocinero | cocinero@restaurante.com | cocinero123 |

## API REST

Base URL: `https://n89dh6y6.functions.insforge.app/api`

### Autenticación

```
POST /api/auth/login       { email, password } → { accessToken, user }
GET  /api/auth/me          → usuario actual
PUT  /api/auth/profile     { name, ... } → perfil actualizado
```

### Endpoints principales

Todos requieren header `Authorization: Bearer <token>`.

#### Categorías
```
GET    /api/categories?page=1
GET    /api/categories/:id
POST   /api/categories      { name, description }
PUT    /api/categories/:id  { name, description }
DELETE /api/categories/:id
```

#### Productos
```
GET    /api/products?page=1&search=&category_id=&active=true
GET    /api/products/:id
POST   /api/products        { code, name, price, category_id, ... }
PUT    /api/products/:id    { ... }
DELETE /api/products/:id
```

#### Mesas
```
GET    /api/tables
GET    /api/tables/:id
POST   /api/tables          { table_number, capacity }
PUT    /api/tables/:id      { ... }
PATCH  /api/tables/status/:id { status }
```

#### Caja
```
GET    /api/cash-register/current
POST   /api/cash-register/open   { initial_amount, observations }
POST   /api/cash-register/close/:id  { counted_cash }
```

#### Pedidos
```
GET    /api/orders?status=&table_id=
POST   /api/orders   { table_id, items: [{ product_id, quantity, unit_price }], ... }
PATCH  /api/orders/status/:id  { status }
```

#### Cocina
```
GET    /api/kitchen/queue
GET    /api/kitchen/ready
PATCH  /api/kitchen/accept/:id
PATCH  /api/kitchen/mark-ready/:id
POST   /api/kitchen/incident  { order_id, message }
```

#### Pagos
```
POST /api/payments  { order_id, type, amount, reference }
```

#### Facturación
```
POST /api/invoices  { order_id, customer_name, customer_document_type, ... }
POST /api/invoices/credit-note  { invoice_id, reason, total }
POST /api/invoices/resend-email/:id
```

#### Reportes
```
GET /api/reports/sales?from=&to=
GET /api/reports/by-cashier?from=&to=
GET /api/reports/top-products?from=&to=
GET /api/reports/profit?from=&to=
GET /api/reports/export/csv?from=&to=
```

## Base de datos

18 tablas principales con RLS policies, triggers de auditoría, y actualización automática de timestamps.

### Esquema

- `categories` - Categorías del menú
- `products` - Productos del menú
- `suppliers` - Proveedores
- `inventory` - Stock por producto
- `inventory_movements` - Movimientos de inventario
- `purchases` / `purchase_items` - Compras a proveedores
- `tables` - Mesas del restaurante
- `cash_registers` - Apertura/cierre de caja
- `cash_register_movements` - Ingresos/egresos manuales
- `orders` / `order_items` - Pedidos y detalle
- `payments` - Pagos
- `invoices` / `invoice_items` - Facturación
- `credit_notes` - Notas de crédito
- `notifications` - Alertas del sistema
- `audit_logs` - Auditoría de cambios

## Comandos InsForge

```bash
# Login
npx @insforge/cli login --user-api-key <key>

# Migraciones
npx @insforge/cli db import migrations/<file>.sql

# Edge Functions
npx @insforge/cli functions deploy api --file functions/api.ts

# Ver tablas
npx @insforge/cli db tables
```
