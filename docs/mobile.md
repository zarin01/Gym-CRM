# Mobile apps

Plan: PWA now, Expo store apps after the pilot gym bills one clean cycle.
Full reasoning, costs and timing are in the plan doc ("Gym CRM: Apps,
Hosting & Maintenance Plan").

## Phase 1: PWA (live)

- The member app is `/app` in `apps/web`, installable via `src/app/manifest.ts`.
- Same code, same deploys. No store review, no fees.
- To do: per-gym name, colours and icon in the manifest (from tenant settings).

## Phase 2: Expo app (`apps/mobile`)

`apps/mobile` already holds the launch logic (forced update, sign-in state,
gym picker) on the shared `@gym/api` client, with tests. Turning it into a
real Expo app is listed in `apps/mobile/README.md`.

### Accounts (owner creates these; none exist yet)

- Apple Developer Program, as an organization ($99/year, needs a D-U-N-S number).
- Google Play Console, organization account ($25 once).
- Expo account (free to start).

### Release process

1. **Every merge to main**: `eas update --channel preview` (staff test builds pick it up).
2. **JS-only fix to production**: `eas update --channel production`. No review.
   Only builds with the same runtime version receive it.
3. **Native change or Expo SDK bump**: bump `version`, `eas build -p all --profile production`,
   then `eas submit`. Internal testing (TestFlight / Play internal) → 3 Lions
   staff → staged rollout 10% → 50% → 100% (Play) / phased release (iOS).
4. **Force an update**: set `MIN_APP_VERSION` in Vercel to the oldest version
   you still support. Older apps show "Update required" (`/api/v1/meta`).
5. **Roll back an OTA**: republish the previous update to the channel
   (`eas update:republish`).

### Store review checklist

- Reviewer demo gym with fake data and a demo login in the review notes.
- In-app account deletion (exists: `/account/security`).
- Privacy policy URL and the data-collection forms (App Privacy / Data safety).
- Memberships are bought on the web in the first release.

### Push notifications

Expo Push Service in front of APNs/FCM. Device tokens per login in a new
table; sends go through the job queue (`email.send`'s sibling, `push.send`)
so retries, dead-job alerts and opt-outs work the same as email.
