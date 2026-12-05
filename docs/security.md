# Security

What protects the app, where it lives, and what you need to switch on.

## Settings to turn on in GitHub (one time)

These are repo settings, so they can't be set from code. Repo → **Settings**:

1. **Code security** → turn on **Secret scanning** and **Push protection** (free on public repos). Push protection blocks a push that contains an API key or token.
2. **Code security** → turn on **Dependency graph**, **Dependabot alerts** and **Dependabot security updates**. The Dependency review check fails with "Forbidden" until the dependency graph is on.
3. **Rules → Rulesets → New branch ruleset**, target `main`:
   - Restrict deletions; Block force pushes
   - Require a pull request before merging (0 approvals is fine while you're solo)
   - Require status checks to pass: `check` (CI). After this PR merges, also add `Analyze (javascript-typescript)`, `Analyze (actions)` and `review` (Dependency review)
   - Bypass list: leave empty, or add yourself as admin for emergencies
4. **Code security** → **Private vulnerability reporting** on (SECURITY.md points people there).
5. **Actions → General** → Workflow permissions: **Read repository contents** (workflows ask for more when they need it).

## In code

| Area | What | Where |
|---|---|---|
| Rate limits | Sign-in (per IP and per email), sign-up, password reset (per IP, per email), 2FA, invites (per user, per gym), invite accept. Counters in Postgres, shared by every server instance, atomic. Keys are hashed. | `apps/web/src/lib/rate-limit.ts`, migration 0005 |
| Bot protection | Honeypot field always; Cloudflare Turnstile when keys are set | `lib/bot.ts`, `components/auth/bot-fields.tsx` |
| Closed endpoints | Better Auth's own HTTP sign-in/sign-up/reset/2FA endpoints are closed; our server-action forms (with the checks above) are the only way in | `app/api/auth/[...all]/route.ts` |
| Client IP | Only a header the host overwrites is trusted (`x-vercel-forwarded-for` on Vercel, `CLIENT_IP_HEADER` elsewhere) | `lib/client-ip.ts` |
| 2FA | Authenticator app (TOTP) + 10 backup codes, 30-day trusted device option, lockout after 5 wrong codes. Required for owners and admins before they can open a gym. Secrets encrypted by Better Auth. | `lib/auth.ts`, `/account/security`, `lib/tenant-context.ts` |
| Sessions | Device list with IP and last activity, sign out one device or all others. Password reset signs out everywhere. Turning 2FA off or deleting the login needs the password. | `/account/security` |
| Headers | Per-request nonce CSP with `strict-dynamic`, no framing, `object-src 'none'`, `form-action 'self'`; HSTS, nosniff, COOP/CORP, Referrer-Policy, Permissions-Policy | `src/proxy.ts`, `lib/security/csp.ts`, `next.config.ts` |
| Cookies | `__Secure-` prefix, HttpOnly, Secure, SameSite=Lax. Lax (not Strict) so links from emails keep you signed in; CSRF is handled by Origin checks instead | `lib/auth.ts` |
| CSRF | Origin / Sec-Fetch-Site check on every non-GET request (server actions also get Next's own check). `/api/webhooks/*` is exempt and must verify signatures | `src/proxy.ts` |
| Field encryption | Medical notes and emergency contacts: AES-256-GCM in the app, bound to gym + person, so the database, backups and audit log only see ciphertext | `packages/db/src/crypto.ts`, `sensitive.ts` |
| Export | Managers: `/g/<gym>/people/<id>/export`. Members: "Download my data" on `/account/security`. Both logged. | `packages/db/src/privacy.ts` |
| Erase | Managers: `/g/<gym>/people/<id>/privacy`. Scrubs name, contact details, DOB, custom fields, medical data, login link, pending invites, and those values in the audit log. Keeps payment and attendance rows (no name attached) for the books. | migration 0008 |
| Delete login | Members delete their own login (not allowed for a gym's only owner). Gym records stay with the gym, unlinked. | `/account/security` |
| Jobs | Postgres queue, enqueued in the same transaction as the change, retried with backoff (30s doubling to 1h, 8 tries), dead jobs and backlogs alert Sentry, payloads encrypted, purged after 7 days | `packages/db/src/jobs.ts`, `lib/jobs.ts`, `/api/jobs/run` |
| CI | CodeQL (security-extended) on TS and workflow files, dependency review on PRs, `pnpm audit`, actions pinned to commit SHAs, checkout without persisted credentials | `.github/workflows` |

## Rotating the field encryption key

1. Generate a new key and put it **first**: `FIELD_ENCRYPTION_KEYS="2:<new>,1:<old>"`. Deploy. New writes use key 2; old values still decrypt.
2. Re-encrypt each gym's rows: `withContext({ tenantId, userId: <an owner> }, reencryptSensitive)`.
3. When nothing uses key 1 any more, remove it and deploy.

Job payloads use the same keys; they're deleted a week after they finish, so just wait a week before dropping an old key.

## Not done yet (deliberately)

- **QR code** for 2FA setup: people type or tap the key for now. A tiny QR encoder can come later without new dependencies.
- **Billing and reconciliation jobs**: the queue is ready; handlers land with Stripe.
- **Passkeys**: Better Auth has a plugin; worth adding once members use the app on phones.
- **CSP reporting**: add a `report-to` endpoint once Sentry is live, to catch anything the policy blocks.
