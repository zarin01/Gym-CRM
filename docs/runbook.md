# Runbook

What to do when something breaks, and the routine jobs that keep it from
breaking. Keep this short and current; fix it right after any incident where
it was wrong.

## Where to look

| What | Where |
|---|---|
| Is it up? | `https://<app domain>/api/health` (app) and `/api/health/ready` (app + database) |
| Errors | Sentry → project → Issues (filter `environment:production`) |
| Server logs | Vercel → Project → Logs |
| Database | Neon console → `production` branch → Monitoring |
| Background jobs | `/api/jobs/run` response, or SQL: `select status, count(*) from job group by 1` |
| Who changed what | `/g/<gym>/activity` or the `audit_log` table |
| Deploys | GitHub → Actions → Deploy; Vercel → Deployments |

## Severity

| Level | Means | First response | Updates |
|---|---|---|---|
| SEV1 | Site down, sign-in broken for everyone, or member data exposed | 15 min | every 30 min |
| SEV2 | One core flow broken for a gym: billing, booking, check-in, sign-in | 1 hour | every 2 hours |
| SEV3 | A feature broken with a workaround | next business day | when fixed |

## Any incident, in order

1. **Acknowledge** the alert so nobody else starts on it.
2. **Status page**: post "Investigating" with what users see (SEV1/SEV2).
3. **Stop the bleeding before finding the cause.** If it started after a
   deploy, roll back the code first (below). If data is being damaged, put
   the app in read-only mode by rolling back, then restore.
4. **Fix**, ship through the normal pipeline (PR → staging → production).
5. **Status page**: "Resolved", with one plain sentence on what happened.
6. **Write-up** within 5 days for SEV1/SEV2: timeline, cause, what we change
   so it can't recur. Blameless. Save it under `docs/incidents/YYYY-MM-DD-<slug>.md`.

## Playbooks

### Site down / `/api/health` failing
- Vercel status page and Vercel → Deployments: did a deploy just go out?
  Roll back: Deployments → the previous production deploy → **Promote**.
- If `/api/health` is fine but `/api/health/ready` fails, it's the database:
  see next.

### Database unreachable or slow (`/api/health/ready` 503)
- Neon status page and console: compute suspended, at its CU limit, or out
  of connections? Raise the compute max for the `production` branch.
- Too many connections: check `DATABASE_URL` uses the `-pooler` host and
  `DATABASE_POOL_MAX` is 5 in Vercel.

### Bad deploy (errors spike right after release)
- Vercel → Deployments → previous production deploy → **Promote**. Takes
  seconds and needs no rebuild.
- Migrations are forward-only. They're written to be backward compatible,
  so old code runs on the new schema. If a migration itself is the problem,
  write a new migration that fixes it; don't edit the old one.

### Data damaged or deleted by mistake
- Find when: `audit_log` has every change with the time and who did it.
- Small and recent: undo from the audit log's `changes` (old values are there).
- Large: Neon → Branches → `production` → **Restore** to just before the
  time. Neon keeps a backup branch of the pre-restore state, so this is
  reversible. Everything written after that time is lost, so prefer making
  a branch at the earlier time and copying the affected rows back.

### Emails not arriving
- Resend dashboard → Logs: bounced, blocked, or never sent?
- Never sent: dead jobs? `select id, kind, last_error from job where status = 'dead' order by id desc limit 20`.
- After fixing the cause, retry: `update job set status = 'ready', run_at = now(), attempts = 0 where status = 'dead' and kind = 'email.send'`.

### Job queue backing up (Sentry `JobQueueBacklog`)
- Is the cron running? Vercel → Project → Cron Jobs. Check `CRON_SECRET` is
  set in Vercel (without it the route answers 404 to everyone).
- One job type failing in a loop: look at `last_error` and fix that handler.

### Suspected data breach (SEV1)
- Rotate what may have leaked: `BETTER_AUTH_SECRET` (signs everyone out),
  database passwords, API keys. `FIELD_ENCRYPTION_KEYS` rotation is in
  `docs/security.md`.
- Keep evidence: don't delete logs. Export the relevant `audit_log` rows.
- Tell affected gyms within 72 hours, in writing, with what was exposed and
  what they should do. Get legal advice before sending (the plan doc has notes).

### Lost access to an account (Vercel, Neon, GitHub, domain)
- Recovery codes for each live in the password manager under "Gym CRM ops".
  If they're not there, add them now.

## Routine

| When | Job |
|---|---|
| Weekly (Mon) | Merge green Dependabot PRs; read any that are majors |
| Monthly (1st Tue) | Patch day: framework/auth/DB library updates, Node minor; check Sentry top issues, dead jobs, Neon slow queries, spend |
| Quarterly | Restore drill (below); rotate `CRON_SECRET` and API keys; review who has production access |
| Yearly | Rotate `FIELD_ENCRYPTION_KEYS`; Node LTS and Postgres major upgrades; renew Apple Developer account |
| Within 24h | Any critical advisory in Next.js, React, Better Auth, Drizzle, postgres.js or Node |

## Restore drill

Proves the nightly backup can be restored, and how long it takes. Needs the
backup private key (kept offline) and Docker:

```bash
export BACKUP_BUCKET=... AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_ENDPOINT_URL=...
scripts/restore-drill.sh
```

No Docker? Create an empty local database and pass it:
`RESTORE_DB_URL=postgres://you@localhost/restore_drill scripts/restore-drill.sh`.

It fails if the newest backup is over 36 hours old, if it won't decrypt or
restore, if there are no gyms, or if any gym table has row-level security off.

### Restore drill log

| Date | Backup file | Restore time | Total | By | Notes |
|---|---|---|---|---|---|
| | | | | | First drill due once backups are switched on |
