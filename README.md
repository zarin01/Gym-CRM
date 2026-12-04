# Gym CRM

Multi-tenant CRM for martial arts gyms. Striking first (pilot: 3 Lions Muay Thai), then MMA, grappling and parkour as config, not code.

## Layout

```
apps/web          Next.js 16 (App Router) + React 19 + Tailwind 4
  /app            Member app (PWA): Today, Schedule, Progress, Account
  /dashboard      Owner/staff dashboard
  /api/auth       Better Auth
packages/db       Drizzle schema, migrations, RLS, tenant helpers, tests
```

An Expo app can go in `apps/mobile` later and reuse `@gym/db` types plus a REST layer.

## Run it

```bash
pnpm install
pnpm dev                  # http://localhost:3000  (mockups need no database)
```

With a database:

```bash
cp .env.example .env      # fill BETTER_AUTH_SECRET
docker compose up -d      # Postgres 16, creates the gymcrm_app role
pnpm db:migrate
pnpm db:seed              # 3 Lions pilot tenant
pnpm test                 # tenant isolation tests
```

## Tenant isolation

- Every gym-owned table has a non-null `tenant_id`, RLS enabled and one policy: `tenant_id = current_setting('app.tenant_id')`.
- The app connects as `gymcrm_app` (not owner, no `BYPASSRLS`), so RLS can't be skipped by a forgotten `where`.
- App code reaches gym data only through `withTenant(tenantId, tx => ...)`, or `asTenantUser(slug, roles, fn)` in the web app, which also checks the session and role. The setting is transaction-local, so it can't leak across pooled connections.
- No tenant set means zero rows, not all rows.
- `packages/db/test/rls.test.ts` checks all of this against a real Postgres, including a guard that fails if a new table with `tenant_id` ships without RLS.

## Dependencies

Kept minimal on purpose. Runtime deps:

| Package | Why | Notes |
|---|---|---|
| next, react, react-dom | App framework | Latest patched line (16.5.0 covers the Nov 2026 advisories) |
| better-auth | Auth, sessions in our own Postgres | Pinned; frequent security releases, so watch Dependabot |
| drizzle-orm | Typed SQL, migrations, RLS policies in schema | |
| postgres | Postgres driver | Zero dependencies |
| server-only | Build error if server code reaches the browser | From the React team, no code |

Dev only: typescript, turbo, tailwindcss, drizzle-kit, @types/*. No UI kit, no icon library (inline SVGs), no test runner (Node's built-in `node:test`), no UUID library.

Supply-chain settings (`pnpm-workspace.yaml`, `.npmrc`): exact versions, install scripts blocked except esbuild, new versions must be 24h old before install, `pnpm audit` in CI, weekly Dependabot.
