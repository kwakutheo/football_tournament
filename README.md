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

On Windows, after completing the database setup, double-click `start-otwetiri.bat` to start the API on port `4002` and the web application on port `3002`. The launcher opens each application in its own terminal and checks that the required setup and ports are available.

## Validation commands

```bash
npm run build
npm test
```

The API health endpoint is `GET /api/v1/health`. It reports API availability and attempts a database connectivity check.

## Live matchday operations

Administrators can open `http://localhost:3002/admin/staff` to create named staff accounts. A `LIVE_REPORTER` can enter events from `http://localhost:3002/admin/live` after an official has saved the lineup and started the match. The live console records goals, assists, penalties, cards, substitutions, injuries, and goalkeeper saves; event edits and removals are restricted to officials and written to the audit trail. Mark goalkeepers in the match-day lineup before recording saves so the resulting player statistics remain attributable.

The public live match centre is available at `http://localhost:3002/public/live` and refreshes published in-progress fixtures automatically.

## Production deployment

The recommended production arrangement is:

- **Supabase**: hosted PostgreSQL database.
- **Render**: NestJS API service.
- **Vercel**: Next.js web application.

### Render API service

Create a Render Web Service from this repository using the repository root as the Root Directory:

```text
Build Command: npm ci && npm run prisma:generate --workspace=@otwetiri/api && npm run prisma:migrate:deploy --workspace=@otwetiri/api && npm run build --workspace=@otwetiri/api
Start Command: npm run start --workspace=@otwetiri/api
```

Set these Render environment variables:

```text
DATABASE_URL=<Supabase Session Pooler connection string>
JWT_SECRET=<long random secret>
JWT_EXPIRES_IN=1d
WEB_ORIGIN=https://<your-vercel-domain>
SEED_ADMIN_USERNAME=tk_admin
SEED_ADMIN_PASSWORD=<strong production password>
SEED_ADMIN_NAME=Theophilus Ayebeng
```

The API automatically uses Render's `PORT` value in production. After the first deployment, verify `https://<your-render-domain>/api/v1/health`.

### Vercel web application

Import the same repository into Vercel and set the Root Directory to `apps/web`. Add this environment variable:

```text
NEXT_PUBLIC_API_URL=https://<your-render-domain>/api/v1
```

After Vercel gives you its production domain, set that exact domain as Render's `WEB_ORIGIN` and redeploy the API. Run the seed command once against the Supabase database before signing in:

```bash
npm run prisma:seed --workspace=@otwetiri/api
```

Never commit production passwords, JWT secrets, or database connection strings. Keep Prisma migration files in source control and use `prisma migrate deploy` for production schema changes.
