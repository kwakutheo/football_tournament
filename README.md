# Otwetiri Football Tournament Management System

Phase 2 implementation for the Otwetiri Football Tournament Management System, based on `blueprint.md`.

## Workspace status

This repository started as an empty workspace containing only the approved blueprint. It now uses an npm-workspaces monorepo:

```text
apps/api       NestJS REST API, Prisma, authentication foundations
apps/web       Next.js admin and public application shells
packages/shared Shared tournament constants and types
docs           Architecture and development notes
```

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- PostgreSQL 14 or newer

A PostgreSQL server must be running and the `DATABASE_URL` must point to a valid database and credentials before migrations can run.

## Setup

1. Copy `.env.example` to `.env`, then place the API values in `apps/api/.env` and the web value in `apps/web/.env.local`.
2. Set a real `DATABASE_URL` and a long random `JWT_SECRET`.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Generate the Prisma client:

   ```bash
   npm run prisma:generate
   ```

5. Create the first development migration after PostgreSQL is running:

   ```bash
   npm run prisma:migrate -- --name init
   ```

6. Seed the initial administrator using `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD`, and `SEED_ADMIN_NAME` in `apps/api/.env`, then run. The development defaults are `tk_admin`, `password123`, and `Theophilus Ayebeng`:

   ```bash
   npm run prisma:seed --workspace @otwetiri/api
   ```

7. Start both applications in separate terminals:

   ```bash
   npm run dev:api
   npm run dev:web
   ```

The API runs at `http://localhost:4002/api/v1`, Swagger is available at `http://localhost:4002/api/docs`, and the web application runs at `http://localhost:3002`.

On Windows, after completing the database setup, double-click `run-otwetiri.bat` to start the API on port `4002` and the web application on port `3002`. The launcher opens each application in its own terminal and checks that the required setup and ports are available.

## Validation commands

```bash
npm run build
npm test
```

The API health endpoint is `GET /api/v1/health`. It reports API availability and attempts a database connectivity check.

## Live matchday operations

Administrators can open `http://localhost:3002/admin/staff` to create named staff accounts. A `LIVE_REPORTER` can enter events from `http://localhost:3002/admin/live` after an official has saved the lineup and started the match. The live console records goals, assists, penalties, cards, substitutions, injuries, and goalkeeper saves; event edits and removals are restricted to officials and written to the audit trail. Mark goalkeepers in the match-day lineup before recording saves so the resulting player statistics remain attributable.

The public live match centre is available at `http://localhost:3002/public/live` and refreshes published in-progress fixtures automatically.
