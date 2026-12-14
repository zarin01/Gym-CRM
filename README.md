# Gym CRM

Multi-tenant CRM for martial arts gyms. Striking first (pilot: 3 Lions Muay Thai), then MMA, grappling and parkour as config, not code.

## Layout

```
apps/web          Next.js 16 (App Router) + React 19 + Tailwind 4
  /app            Member app (PWA): Today, Schedule, Progress, Account
  /dashboard      Owner/staff dashboard
  /api/auth       Better Auth
  /api/v1         Versioned JSON API for the mobile app and integrations (docs/api.md)
  /api/health     Uptime checks: /api/health (app) and /api/health/ready (app + database)
apps/mobile       Future Expo app; today its launch logic on the shared client (docs/mobile.md)
packages/api      API types + typed fetch client, zero dependencies, shared by web and mobile
packages/db       Drizzle schema, migrations, RLS, audit log, tenant helpers, tests
packages/email    Email templates (invite, password reset, receipt) and sending
docs/deploy.md    Hosting, secrets, previews, backups: what to set up and how
docs/security.md  Rate limits, 2FA, CSP, encryption, export/erase, jobs, CI scanning, GitHub settings to turn on
docs/runbook.md   Incidents, playbooks, maintenance calendar, restore drill
scripts/restore-drill.sh  Restores the newest backup into a throwaway Postgres and checks it
```

## Run it

```bash
pnpm install
pnpm dev                  # http://localhost:3000  (dashboard mockups need no database; /app does)
```

With a database:

```bash
cp .env.example .env      # fill BETTER_AUTH_SECRET and FIELD_ENCRYPTION_KEYS
docker compose up -d      # Postgres 16, creates the gymcrm_app role
pnpm db:migrate
pnpm db:seed              # 3 demo gyms: 3 Lions Muay Thai, Tidewater Jiu-Jitsu, Forge S&C (all fake)
                          # SEED_OWNER_EMAILS=you@example.com makes your login their owner and links it
                          # to the demo member (Maya Torres), so /app shows real data. Sign up first.
                          # Re-running skips gyms that exist and only adds the login link.
pnpm --filter @gym/db test   # database tests (isolation, roles, invites, audit log, encryption, erasure, jobs, rate limits)
pnpm test                 # unit tests (email, error reporting, CSP/CSRF, client IP, API client, mobile launch)
pnpm e2e                  # browser tests; needs `pnpm build` first
pnpm lint                 # Biome
```

## Accounts, gyms and roles

- **Sign up / sign in** at `/sign-up` and `/sign-in` (Better Auth, email + password, sessions in our Postgres). One login can belong to many gyms.
- **Create a gym** at `/gyms`. The creator becomes its owner.
- **Invites** at `/g/<gym>/team`: pick an email and role and we email a one-time link (7 days). The link is also shown once, to copy if the email is slow. Only a SHA-256 hash of the token is stored, the signed-in email must match the invite, and links work once.
- **Forgot password** at `/forgot-password`: emails a one-hour, single-use link. Resetting signs you out everywhere else, and the page never says whether an email has an account.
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

## Email

Templates live in `packages/email` as plain functions (no template engine). `pnpm --filter @gym/email preview` writes them to HTML files to look at.

Locally and in tests nothing is sent: `EMAIL_TRANSPORT=log` (the default) prints each email in the terminal, reset links included. With `EMAIL_TRANSPORT=resend` it posts to Resend's API, but outside production it refuses unless `EMAIL_REDIRECT_TO` is set, and then every email goes to that one inbox. So staging and previews can't email real members.

## Audit log and errors

- Every insert, update and delete on a gym table is written to `audit_log` by a Postgres trigger, with the signed-in user, the database role and the changed columns (old → new). App code can't skip it. Secrets (anything named like token, secret or password) are stored as `[redacted]`.
- It's append-only: the app role can only read it (owners and admins of that gym, via RLS), and a trigger blocks update, delete and truncate even for the database owner.
- App events that aren't row changes (like `invite.email_queued`) go through `recordEvent(tx, "area.action")`.
- New gym tables must call `select app_audit_attach('table_name')` in their migration. A test fails if one is missed.
- Owners and admins see it at `/g/<gym>/activity`.
- Server and browser errors go to Sentry when `SENTRY_DSN` is set, without the Sentry SDK. See `docs/deploy.md`.

## Security

Rate limits and bot checks on every auth form, required 2FA for owners and admins, a device list with remote sign-out, nonce-based CSP, CSRF checks, encrypted medical notes and emergency contacts, member data export and erasure, and a retrying job queue for email. Details and the GitHub settings to switch on: [docs/security.md](docs/security.md).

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

CI (`.github/workflows/ci.yml`) runs on every PR: audit, lint, unit tests, typecheck, build, migrations on a fresh Postgres, database tests, then browser tests.

No new runtime dependencies for email or error monitoring: Resend and Sentry are called with `fetch`, which saves ~100 packages compared with their SDKs. Deploy workflows use only `curl`, `jq`, `psql` and a pinned Vercel CLI run through `npx`, no third-party GitHub Actions beyond checkout, pnpm and Node setup.

## Deploying

See [docs/deploy.md](docs/deploy.md): Vercel + Neon, a preview URL and database branch for every PR, staging on merge, production on approval, nightly encrypted backups.
