# Deploys, secrets and backups

Everything here is set up in code but **switched off until you add the accounts and secrets below**. The workflows skip quietly while their settings are missing, so CI stays green.

## The setup

| Piece | Host | Why |
|---|---|---|
| Web app | **Vercel** (Pro plan; Hobby is non-commercial only) | Built for Next.js, preview URL per deploy, no servers to run |
| Postgres | **Neon** (Launch plan to start, Scale later) | Serverless Postgres 17, a database branch per PR in seconds, point-in-time restore (7 days on Launch, 30 on Scale) |
| Email | **Resend** | Simple REST API, no SDK needed, idempotency keys, domain auth |
| Errors | **Sentry** | Free developer tier is fine for the pilot |
| Backups | Any S3-compatible bucket (**Cloudflare R2** or Backblaze B2) | Nightly encrypted dump, on top of Neon's restore window |

All deploys run from **GitHub Actions**, not Vercel's Git integration (`apps/web/vercel.json` turns that off). That way migrations always run before the code that needs them, and database owner credentials only live in GitHub, never in Vercel.

```
PR opened/updated ──► preview.yml : Neon branch preview/pr-N (copy of staging) → migrate → Vercel preview → PR comment with link
PR closed         ──► preview.yml : delete the Neon branch
merge to main     ──► deploy.yml  : migrate staging → deploy → alias to your staging domain
Run workflow      ──► deploy.yml  : target=production → waits for approval → migrate production → deploy --prod
every night       ──► backup.yml  : pg_dump production → encrypt → upload to bucket
```

## Environments

| | Database | Emails | Who can see it |
|---|---|---|---|
| Local | Docker Postgres | Printed in the terminal, never sent | You |
| PR preview | Neon branch from **staging** | Redirected to one test inbox | Anyone with the link (turn on Vercel deployment protection) |
| Staging | Neon branch `staging`, fake/seed data only | Redirected to one test inbox | You, Jeni for testing |
| Production | Neon branch `production` | Sent for real | Gyms and members |

Previews branch from staging, not production, so real member data never ends up in a preview. The email code also refuses to send for real outside production unless `EMAIL_REDIRECT_TO` is set.

## One-time setup checklist

### 1. Neon

1. Create a project (Postgres 17). Pick the AWS region closest to your Vercel function region (for example `us-west-2` with Vercel `pdx1`, or `us-east-1` with `iad1`).
2. Rename the default branch to `production`. Create a branch `staging` from it **now, while it's empty**, so staging never holds real data.
3. In the console, add a role `gymcrm_owner` (owns the schema, runs migrations). This one is Neon-managed so CI can fetch its connection string.
4. On **each** of `production` and `staging`, connect as `gymcrm_owner` and create the app role with SQL (not the console, so it doesn't get Neon's admin group):
   ```sql
   CREATE ROLE gymcrm_app LOGIN PASSWORD '<long random password>' NOSUPERUSER NOBYPASSRLS;
   GRANT USAGE ON SCHEMA public TO gymcrm_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gymcrm_app;
   ```
   Use a different password for production and staging. Every deploy checks this role can't bypass row-level security (`scripts/verify-app-role.sql`) and stops if it can.
5. Create an API key (Account settings → API keys) for CI.

### 2. Vercel

1. Create a project linked to this repo, **Root Directory `apps/web`**, framework Next.js. Note the Org ID and Project ID (Project → Settings).
2. Create a token (Account → Tokens) scoped to that team.
3. Domains: production domain (e.g. `app.yourgymcrm.com`) and a staging one (e.g. `staging.yourgymcrm.com`).
4. Set function region to match Neon.
5. Turn on Deployment Protection for previews.
6. Environment variables (Project → Settings → Environment Variables):

| Name | Production | Preview (staging + PRs) |
|---|---|---|
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` | a **different** value |
| `EMAIL_TRANSPORT` | `resend` | `resend` (or `log`) |
| `RESEND_API_KEY` | live key | separate key |
| `EMAIL_FROM` | `Gym CRM <no-reply@mail.yourdomain>` | same |
| `EMAIL_REDIRECT_TO` | *(leave empty)* | your test inbox |
| `SENTRY_DSN` | from Sentry | same |
| `DATABASE_POOL_MAX` | `5` | `5` |
| `FIELD_ENCRYPTION_KEYS` | `1:` + `openssl rand -base64 32` | the **staging** key (previews copy staging data) |
| `CRON_SECRET` | `openssl rand -hex 32` (Vercel Cron sends it to `/api/jobs/run`) | a different value |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | from Cloudflare Turnstile (free) | Cloudflare's test keys, or leave empty |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | *(leave empty until billing goes live; test keys only for now)* | Stripe **test** keys, see `docs/billing.md` |
| `PAYMENTS_DEMO` | *(never)* | `1` to use demo payments on a preview without Stripe keys |

Keep a copy of each `FIELD_ENCRYPTION_KEYS` value in your password manager. Losing it means losing every member's medical notes and emergency contacts, and backups can't help (they hold ciphertext). Rotating keys: see `docs/security.md`.

`DATABASE_URL`, `BETTER_AUTH_URL`, `APP_URL` and `SENTRY_ENVIRONMENT` are passed per deploy by the workflows, so don't set them in Vercel.

### 3. GitHub (repo → Settings)

Create two **Environments**: `staging` and `production`. On `production`, add yourself as a required reviewer and limit it to the `main` branch.

| Where | Name | Value |
|---|---|---|
| Repo variable | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | from Vercel |
| Repo variable | `NEON_PROJECT_ID` | from Neon |
| Repo variable | `NEON_OWNER_ROLE` | `gymcrm_owner` |
| Repo variable | `NEON_DATABASE` | `neondb` (or your DB name) |
| Repo secret | `VERCEL_TOKEN`, `NEON_API_KEY` | tokens from above |
| Repo secret | `STAGING_APP_DB_PASSWORD` | staging `gymcrm_app` password (previews copy staging) |
| `staging` env secret | `DATABASE_OWNER_URL` | staging, `gymcrm_owner`, direct (non-pooled) host |
| `staging` env secret | `DATABASE_URL` | staging, `gymcrm_app`, **pooled** host (`-pooler`) |
| `staging` env variable | `APP_DOMAIN` | `staging.yourdomain` |
| `production` env secret | `DATABASE_OWNER_URL`, `DATABASE_URL` | same shape, production branch |
| `production` env variable | `APP_DOMAIN` | `app.yourdomain` |

Secrets never go in the repo. `.env` is git-ignored; `.env.example` lists every variable with safe defaults.

### 4. Resend

1. Add a sending domain, ideally a subdomain like `mail.yourdomain`, and add the SPF, DKIM and DMARC records it shows.
2. Create two API keys (production, preview) with "sending access" only.

### 5. Sentry

Create a project (platform: Next.js), copy the DSN into Vercel. That's all: the app posts errors straight to Sentry's API with no SDK (`apps/web/src/lib/observability`). Server errors are caught by `instrumentation.ts`, browser errors by the error pages via `/api/errors`. Query strings, cookies, headers and request bodies are never sent, so reset and invite tokens can't leak there.

### 6. Backups

Neon's point-in-time restore is the first line (restore any second within the window, in the console). The nightly `backup.yml` adds a copy outside Neon:

1. Make a bucket (R2 or B2) with a 35-day lifecycle rule and, if offered, object lock.
2. Create a GPG key **on your own machine** and keep the private key offline (password manager or a USB key):
   ```bash
   gpg --quick-gen-key "Gym CRM backups" rsa4096 encrypt never
   gpg --armor --export "Gym CRM backups"   # → BACKUP_GPG_PUBLIC_KEY
   ```
3. In the `production` environment add secrets `BACKUP_GPG_PUBLIC_KEY`, `BACKUP_ACCESS_KEY_ID`, `BACKUP_SECRET_ACCESS_KEY` and variables `BACKUP_BUCKET`, `BACKUP_ENDPOINT_URL` (R2: `https://<account>.r2.cloudflarestorage.com`), `BACKUP_REGION` (`auto` for R2).

**Restore drill** (do it once now, then every quarter):

```bash
aws s3 cp s3://<bucket>/daily/<file>.dump.gpg . --endpoint-url <endpoint>
gpg --decrypt <file>.dump.gpg > restore.dump
createdb restore_test && pg_restore --no-owner -d restore_test restore.dump
psql restore_test -c "select count(*) from tenant"
```

## Day to day

- **Ship to staging:** merge a PR into `main`.
- **Ship to production:** Actions → Deploy → Run workflow → `production`, then approve. Production only deploys from `main`.
- **Roll back code:** Vercel → Deployments → previous production deploy → Promote. Migrations are forward-only, so write them to be backward compatible (add columns before using them, drop them a release later).
- **Roll back data:** Neon → Branches → `production` → Restore to a time before the problem.
- **Who changed what:** `/g/<gym>/activity` (owners and admins), backed by the append-only `audit_log` table.
