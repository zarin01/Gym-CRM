# Gym types (verticals)

The CRM serves different kinds of businesses from one codebase: Muay Thai and BJJ
today, strength & conditioning gyms, and later golf courses and others. What
differs between them is **data and config, not code paths**.

## How it works

- `tenant.business_type` is one of `martial_arts`, `fitness`, `golf`, `other`.
- `packages/db/src/business-types.ts` defines, per type: which features are on,
  the words the app uses ("class" vs "tee time", "coach" vs "pro"), how members
  see progress, and starter disciplines.
- `tenant.settings` (jsonb) overrides any of that per gym: `features`, `terms`,
  `announcement`, `brandColor`. `gymConfig(type, settings)` merges the two.
- Screens read `gym.config` (features, terms, progress kind). They never branch
  on the business type directly.

| | Martial arts | Fitness (S&C) | Golf |
|---|---|---|---|
| Progress | Ranks (belts, armbands, stripes) | Benchmarks (PRs, tests) | Attendance for now; handicap later |
| Classes | Yes | Yes | Clinics and lessons |
| Kids / families | Yes | Off by default | Yes |
| Resource booking | No | No | Tee times (planned) |

## Setup wizard and settings

- New gyms land on `/g/<slug>/setup` after "Create gym". The owner picks what
  they teach (S&C, MMA, BJJ, Boxing, Kickboxing, Muay Thai, several allowed),
  a rank system per art, kids/sparring, staff title, inventory and starter plans.
- `packages/db/src/setup.ts` is pure: `parseSetupAnswers` validates the answers,
  `planSetup` turns them into a business type, a settings patch and starter
  rows. `applyGymSetup` (`gym-settings.ts`) writes it in one transaction. It's
  additive: running setup again only adds missing rows, never duplicates.
- `/g/<slug>/settings` edits the same settings by section.
- **How settings are stored:** defaults in code (`business-types.ts`), each gym's
  overrides in `tenant.settings`. Only overrides are stored; a value equal to the
  default is cleared, so changing a default reaches every gym that never touched it.
  Every write goes through `parseGymSettings` (`settings.ts`), which drops unknown
  keys and bad values. Owner-only in the app (`gym.settings`) and in RLS, row
  locked while merging, audit-logged by trigger, and a check constraint keeps the
  column a JSON object under 32 KB. No secrets in settings: everyone in the gym
  can read them.
- Adding a setting: add it to `GymSettings`, parse it in `parseGymSettings`, add a
  test, then a field on the settings page.

## Building blocks

- **Disciplines, programs, class types** are rows. A new art is new rows.
- **Ranks**: `rank_track` per program, `rank` with stripes as child ranks,
  `member_rank`, `promotion_event`. `class_type.min_rank_id` limits who can book
  (e.g. sparring from Green); staff can still add anyone.
- **Benchmarks**: `benchmark` (name, unit, higher-is-better) and
  `benchmark_result`. Members log their own; coaches can log for anyone.
- **Booking** goes through `app_book`, `app_cancel_booking`, `app_check_in`
  (migration 0012): row-locked capacity, waitlist promotion, rank check, check-in
  window. `app_session_roster` shows who's coming without leaking more than a
  member should see (first name + last initial; kids only to staff and family).
  A gym can hide the roster from members with `settings.features.roster = false`.

## Adding a new vertical

1. Add the type to `BUSINESS_TYPES` and `businessTypes` (features, terms, progress).
2. If it needs a new progress model or feature, add tables with RLS
   (`tenantPolicies`) and call `app_audit_attach()` in the migration.
3. Add a seed preset in `seed-data.ts` so there's a demo gym to click through.

## Planned: resource booking (golf, courts, bays)

Tee times don't fit "a class with N spots". The plan:

- `resource` (tee, bay, court, room) belonging to a location, with a type and capacity per slot (e.g. 4 players).
- `resource_schedule` rules (open hours, slot length, price) that generate bookable slots on demand.
- `resource_booking` (resource, starts_at, party size, booker, guests) with an exclusion constraint so slots can't double-book.
- Same member app screens: Schedule shows slots instead of classes when `features.resourceBooking` is on.

Not built yet; nothing in the current schema blocks it.
