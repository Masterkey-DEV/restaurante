---
description: Instructions for RestoPro local-first development
globs: *
alwaysApply: true
---

# RestoPro - Local-First Restaurant Management App

## Architecture

- **Frontend**: Next.js 16 + React 19 + Tailwind CSS 4 + TypeScript
- **Backend**: Rust (Axum) + SQLite (`local-server/`)
- **Auth**: JWT tokens signed with `JWT_SECRET` env var; bcrypt password hashing
- **Storage**: Local filesystem for product images (`uploads/`)
- **Realtime**: Native WebSocket to `ws://localhost:3001/api/ws/kitchen`
- **Offline**: Dexie.js indexedDB caching + sync queue when local server is unreachable

## Project Layout

```
app/                Next.js pages
cloud-legacy/       Old InsForge edge function (not used)
components/         React components
hooks/              Custom React hooks
lib/                Frontend utilities (api-offline, network, realtime, sync, types)
local-server/       Rust offline server
migrations/         Historical PostgreSQL migrations (reference only)
public/             Static assets + service worker
uploads/            Local image storage (gitignored)
```

## Development Workflow

1. Start the local Rust server:
   ```bash
   cd local-server
   cargo run
   ```
   Server runs on `http://localhost:3001/api`.

2. Start the Next.js dev server:
   ```bash
   npm run dev
   ```

3. Default seed users:
   - `admin@restaurante.com` / `admin123` (gerente)
   - `cajero@restaurante.com` / `cajero123` (cajero)
   - `cocinero@restaurante.com` / `cocinero123` (cocinero)

## Running as the Central Server PC (caja)

The PC central acts as the server; other devices connect to its IP.

### Quick start scripts

- **Windows**: double-click `scripts/start-server.bat`.
- **Linux / macOS**:
  ```bash
  ./scripts/start-server.sh
  ./scripts/stop-server.sh
  ```
- **Linux systemd service**:
  ```bash
  sudo ./scripts/install-service.sh
  sudo systemctl status restopro-server
  ```

### Network setup

1. Assign a static IP to the central PC (e.g. `192.168.1.50`).
2. Open firewall ports `3001` (API + WebSocket) and `3000` (frontend, optional).
3. On each client device, open the app and set the server URL to `http://192.168.1.50:3001/api`.
4. Keep `restopro.db` and `uploads/` backed up; they contain all data and product images.

## Docker

### Production / demo

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: http://localhost:3000
- API: http://localhost:3001/api

### Development on Windows (Docker Desktop + WSL2)

```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up --build
```

- Frontend hot reload on http://localhost:3000
- API on http://localhost:3001/api
- Changes to `local-server/` require restarting the `restopro-server-dev` container because Rust does not hot-reload.
- To share with a colleague on Windows, zip the repo (excluding `node_modules`, `.next`, `target`) and send it; they only need Docker Desktop.

## Important Conventions

- Always use `apiOffline` for API calls; never import `@insforge/sdk` (removed).
- The frontend defaults to `local` mode (`http://localhost:3001/api`).
- All mutating API endpoints require a valid JWT Bearer token.
- Role enforcement:
  - `gerente`: full access
  - `cajero`: orders, payments, cash register, tables status, reservations
  - `cocinero`: kitchen endpoints
- Product images: upload via `POST /api/upload/product-image`; files served from `/uploads/`.
- Use Tailwind CSS 4 as configured in `package.json`.

## Testing

```bash
# Rust server tests
cd local-server
cargo test --test e2e_test

# TypeScript type check
npx tsc --noEmit
```
