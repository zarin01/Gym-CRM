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
pnpm test                 # database tests (isolation, roles, invites)
pnpm e2e                  # browser tests; needs `pnpm build` first
pnpm lint                 # Biome
```

## Accounts, gyms and roles

- **Sign up / sign in** at `/sign-up` and `/sign-in` (Better Auth, email + password, sessions in our Postgres). One login can belong to many gyms.
- **Create a gym** at `/gyms`. The creator becomes its owner.
- **Invites** at `/g/<gym>/team`: pick an email and role, get a one-time link (7 days). Only a SHA-256 hash of the token is stored, the signed-in email must match the invite, and links work once. Email delivery comes later; for now you copy the link.
- **Roles:** owner, admin, front desk, coach, member. There's no "parent" role: a member who's an adult in a household can see and book for the kids in it.

| | Owner | Admin | Front desk | Coach | Member / parent |
|---|---|---|---|---|---|
| Gym settings | ✓ | | | | |
| Grant roles | all | all but owner | | | |
| Invite | anyone | staff + members | members | | |
| People | all | all | all | all (read) | self + kids |
| Memberships / billing | ✓ | ✓ | ✓ | | own |
| Gym setup (plans, classes, ranks) | ✓ | ✓ | schedule only | read | read |
| Bookings / check-in | all | all | all | all | self + kids |
| Ranks | ✓ | ✓ | read | record | own |

These rules live in two places on purpose: `packages/db/src/permissions.ts` (what the app shows and allows) and Postgres RLS policies in `packages/db/src/schema` (what the database will return). If the app ever gets it wrong, the database still won't hand over another person's or gym's rows.

## Tenant isolation

- Every gym-owned table has a non-null `tenant_id`, RLS enabled and one policy: `tenant_id = current_setting('app.tenant_id')`.
- The app connects as `gymcrm_app` (not owner, no `BYPASSRLS`), so RLS can't be skipped by a forgotten `where`.
- App code reaches data only through `withContext({ tenantId, userId }, tx => ...)`, or `asGym(slug, permission, fn)` in the web app, which also checks the session and permission. Both settings are transaction-local, so they can't leak across pooled connections.
- Roles are read from `role_assignment` inside Postgres (`app_roles()`), never trusted from the request.
- Every gym table has a RESTRICTIVE tenant policy, so no role rule can ever reach another gym's rows.
- No tenant set means zero rows, not all rows.
- `packages/db/test/rls.test.ts` checks all of this against a real Postgres (27 tests: isolation, each role, parents and kids, invites, gym creation), including a guard that fails if a new table with `tenant_id` ships without RLS. `apps/web/e2e` runs the real sign-up → create gym → invite → accept flow in a browser.

## Dependencies

Kept minimal on purpose. Runtime deps:

| Package | Why | Notes |
|---|---|---|
| next, react, react-dom | App framework | Latest patched line (16.5.0 covers the Nov 2026 advisories) |
| better-auth | Auth, sessions in our own Postgres | Pinned; frequent security releases, so watch Dependabot |
| drizzle-orm | Typed SQL, migrations, RLS policies in schema | |
| postgres | Postgres driver | Zero dependencies |
| server-only | Build error if server code reaches the browser | From the React team, no code |

Dev only: typescript, turbo, tailwindcss, drizzle-kit, @biomejs/biome (lint, one binary instead of ~150 ESLint packages), @playwright/test (e2e), @types/*. No UI kit, no icon library (inline SVGs), no unit test runner (Node's built-in `node:test`), no UUID library.

Supply-chain settings (`pnpm-workspace.yaml`, `.npmrc`): exact versions, install scripts blocked except esbuild, new versions must be 24h old before install, `pnpm audit` in CI, weekly Dependabot.

CI (`.github/workflows/ci.yml`) runs on every PR: audit, lint, typecheck, build, migrations on a fresh Postgres, database tests, then browser tests.
