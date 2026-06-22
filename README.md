# RestoPro - Sistema de Gestión de Restaurante (Local-First)

Sistema full-stack para administración de restaurantes 100% offline-capaz. Backend local en Rust + SQLite, frontend Next.js, autenticación JWT y almacenamiento local de imágenes.

## Stack

- **Frontend:** Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui
- **Backend:** Rust (Axum) + SQLite (`local-server/`)
- **Autenticación:** JWT firmado con `JWT_SECRET` + bcrypt
- **Almacenamiento:** Sistema de archivos local para imágenes (`uploads/`)
- **Realtime:** WebSocket nativo a `ws://localhost:3001/api/ws/kitchen`
- **Desktop:** Tauri v2 (opcional)

## Arquitectura

```
Frontend Next.js (apiOffline + indexedDB cache)
              ↓
      Rust Local Server (Axum)
              ↓
          SQLite (local)
```

### Módulos implementados

| Módulo | Endpoints | Roles |
|--------|-----------|-------|
| Auth | login, me, profile | Todos |
| Categorías | CRUD completo | Gerente |
| Productos | CRUD + búsqueda + filtros + imagen local | Gerente |
| Mesas | CRUD + cambio de estado | Gerente (CRUD), Cajero (estado) |
| Caja | apertura, cierre, movimientos | Gerente, Cajero |
| Pedidos | crear, listar, cambiar estado | Gerente, Cajero |
| Cocina | cola, listos, aceptar, marcar listo, incidencias | Cocinero, Gerente |
| Pagos | registrar, pagos mixtos | Gerente, Cajero |
| Facturación | emitir, nota crédito | Gerente, Cajero |
| Inventario | stock, movimientos, alertas stock bajo | Gerente |
| Proveedores | CRUD | Gerente |
| Reportes | ventas, por cajero, top productos, rentabilidad, export CSV | Gerente |
| Notificaciones | listar, marcar leídas | Todos |
| Auditoría | consulta de cambios | Gerente |

### Roles

- **Gerente**: acceso total
- **Cajero**: caja, ventas, pagos, facturación, reservas
- **Cocinero**: solo cocina

## Requisitos

- Node.js 20+
- Rust 1.80+
- npm/pnpm/bun

## Instalación

```bash
# Instalar dependencias del frontend
npm install

# Iniciar el servidor local
cd local-server
cargo run

# En otra terminal, iniciar el frontend
npm run dev
```

## Configuración

Copiar `.env.example` a `.env.local` y ajustar:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api
JWT_SECRET=cambia-esto-en-produccion
UPLOAD_DIR=uploads
```

## Docker

```bash
docker compose up -d local-server prod
```

- Frontend: http://localhost:3000
- API local: http://localhost:3001/api

## Usuarios de prueba

| Rol | Email | Contraseña |
|-----|-------|-----------|
| Gerente | admin@restaurante.com | admin123 |
| Cajero | cajero@restaurante.com | cajero123 |
| Cocinero | cocinero@restaurante.com | cocinero123 |

## API REST

Base URL: `http://localhost:3001/api`

### Autenticación

```
POST /api/auth/login       { email, password } → { accessToken, user }
GET  /api/auth/me          → usuario actual
PUT  /api/auth/profile     { name, role? } → perfil actualizado
```

### Subida de imágenes

```
POST /api/upload/product-image
Content-Type: multipart/form-data
Authorization: Bearer <token>

image: <archivo jpg/png/webp>
```

Retorna `{ success, filename, url }`. Las imágenes se sirven desde `/uploads/<filename>`.

### Endpoints principales

Todos requieren header `Authorization: Bearer <token>` (salvo `/api/health`).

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
POST   /api/products        { code, name, price, category_id, image_url?, image_path?, iva_percentage }
PUT    /api/products/:id    { ... }
DELETE /api/products/:id
```

#### Mesas
```
GET    /api/tables
GET    /api/tables/:id
POST   /api/tables          { table_number, capacity }
PUT    /api/tables/:id      { table_number, capacity }
PATCH  /api/tables/status/:id { status }
DELETE /api/tables/:id
```

#### Pedidos
```
GET    /api/orders
GET    /api/orders/pending
GET    /api/orders/:id
POST   /api/orders          { table_id?, table_ids?, items, ... }
PUT    /api/orders/:id      { notes }
PATCH  /api/orders/status/:id { status }
POST   /api/orders/:id/add-items { items }
POST   /api/orders/merge-tables { table_ids }
POST   /api/orders/split-bill { order_id, groups, ... }
```

#### Pagos
```
GET    /api/payments/order/:order_id
POST   /api/payments        { order_id, type, amount, reference?, ... }
POST   /api/payments/mixed  { order_id, splits[], ... }
```

#### Caja
```
GET    /api/cash-register/current
GET    /api/cash-register/history
POST   /api/cash-register/open { initial_amount, observations? }
POST   /api/cash-register/close/:id { counted_cash, observations?, order_actions? }
POST   /api/cash-register/movement { type, amount, description?, cash_register_id? }
```

#### Cocina
```
GET    /api/kitchen/queue
GET    /api/kitchen/ready
POST   /api/kitchen/accept/:id
POST   /api/kitchen/mark-ready/:id
POST   /api/kitchen/item-status/:id { status }
POST   /api/kitchen/incident { order_id, message }
GET    /api/ws/kitchen
```

## Testing

```bash
cd local-server
cargo test --test e2e_test
```

## Notas

- El backend ya no depende de servicios en la nube.
- La sincronización cloud fue eliminada; todo opera localmente.
- Las imágenes de producto se almacenan en disco, no en servicios externos.
