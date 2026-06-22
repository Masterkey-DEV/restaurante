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
