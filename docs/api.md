# JSON API (v1)

The web app's pages use server actions. Everything else (the mobile app,
integrations, the PWA's background fetches) uses the versioned JSON API under
`/api/v1`. Types and a typed client live in `packages/api` (`@gym/api`), which
has no dependencies so React Native can use it.

```ts
import { createApiClient } from "@gym/api";
const api = createApiClient({ baseUrl: "https://app.example.com", appVersion: "1.0.0", getToken });
const { sessions } = await api.schedule("3lions");
```

## Endpoints

| Method | Path | Auth | Returns |
|---|---|---|---|
| GET | `/api/v1/meta` | none | `Meta`: API version, `minAppVersion`, server time |
| GET | `/api/v1/me` | signed in | `Me`: the login and its gyms + roles |
| GET | `/api/v1/gyms/:slug/schedule?from=&to=` | any role at the gym | `Schedule`: sessions in the range (default next 7 days, max 31) with the caller's own booking status |
| GET | `/api/health` | none | `Health`: app is up (no DB call) |
| GET | `/api/health/ready` | none | `Health`: app can reach Postgres, 503 if not |

Errors always look like `{ "error": { "code": "not_found", "message": "Gym not found." } }`
with codes `bad_request` 400, `unauthorized` 401, `two_factor_required` 403,
`not_found` 404, `upgrade_required` 426, `rate_limited` 429, `internal` 500.

## Rules

- **Same access rules as the pages.** Every handler runs its queries in
  `withContext`, so row-level security applies. An unknown gym and a gym
  you have no role at both return 404. Owners and admins need 2FA.
- **v1 only grows.** New endpoints and new optional fields are fine. Never
  rename, remove or change the meaning of a field: that's `/api/v2`, served
  side by side until old app versions are gone (raise `MIN_APP_VERSION`).
- Dates are ISO 8601 UTC strings; the gym's timezone comes with schedule
  responses so clients can show local times. Money is integer cents.
- Responses are `Cache-Control: no-store`.
- Writes (booking, check-in) will need CSRF-safe auth: bearer tokens from
  the mobile app, or the browser's Origin check (already enforced by
  `src/proxy.ts`).

## Auth

Today: the session cookie (same origin). For the Expo app, enable Better
Auth's `bearer` plugin and accept `Authorization: Bearer <token>` in
`requireApiUser` (`apps/web/src/lib/api/v1.ts`). Response shapes don't change.
