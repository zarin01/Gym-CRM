// Read and write helpers for the member app. Every function runs inside
// withContext() as the signed-in login, so row-level security decides what
// comes back: a member sees themselves and the kids in their household.
// Counts and rosters that RLS would hide come from the app_* functions in
// migration 0012, which only return what a member may see.
import { sql } from "drizzle-orm";
import { gymConfig, type GymConfig, type GymSettings } from "./business-types.ts";
import type { Tx } from "./client.ts";
import { GymError } from "./tenant.ts";

export type BookingStatus = "booked" | "waitlisted" | "cancelled" | "no_show" | "attended";

export type MemberGym = { tenantId: string; slug: string; name: string; timezone: string; config: GymConfig };

export type RankInfo = { name: string; color: string | null; stripes: number; trackName: string };

export type BenchmarkSummary = {
  id: string;
  name: string;
  unit: string;
  higherIsBetter: boolean;
  category: string | null;
  best: number | null;
  latest: number | null;
  history: { value: number; recordedAt: string }[];
};

export type MemberProfile = {
  id: string;
  firstName: string;
  lastName: string;
  initials: string;
  age: number | null;
  isSelf: boolean;
  rank: RankInfo | null;
  nextRank: { name: string; color: string | null } | null;
  classesSinceRank: number;
  classesNeeded: number | null;
  rankSince: string | null;
  totalClasses: number;
  streakWeeks: number;
  /** Days attended this week, 0 = Monday, in the gym's timezone. */
  thisWeek: number[];
  /** Classes per week, oldest first, last 12 weeks including this one. */
  weekly: number[];
  history: { date: string; label: string }[];
  benchmarks: BenchmarkSummary[];
};

export type MemberSession = {
  id: string;
  startsAt: string;
  durationMin: number;
  status: "scheduled" | "cancelled" | "completed";
  name: string;
  isSparring: boolean;
  ageGroup: string | null;
  programName: string | null;
  coachName: string | null;
  capacity: number | null;
  taken: number;
  waitlisted: number;
  minRank: { name: string; color: string | null } | null;
  /** Booking status for each of my people (self and kids). */
  mine: Record<string, BookingStatus | null>;
  /** Whether each of my people meets the minimum rank. */
  eligible: Record<string, boolean>;
};

export type RosterEntry = {
  displayName: string | null;
  initials: string | null;
  isMine: boolean;
  isMinor: boolean;
  status: BookingStatus;
  rankName: string | null;
  rankColor: string | null;
};

export type MemberAccount = {
  household: { name: string; ownerId: string | null } | null;
  memberships: { personId: string; planName: string; priceCents: number; interval: string | null; type: string; status: string; startDate: string }[];
};

/** Default classes between stripes/ranks when the ladder sets no requirement. */
const DEFAULT_CLASSES_PER_STEP = 24;

export async function getMemberGym(tx: Tx): Promise<MemberGym | null> {
  const rows = await tx.execute<{ id: string; slug: string; name: string; timezone: string; business_type: string; settings: GymSettings }>(
    sql`select id, slug, name, timezone, business_type, settings from tenant where id = app_tenant()`,
  );
  const t = rows[0];
  if (!t) return null;
  return { tenantId: t.id, slug: t.slug, name: t.name, timezone: t.timezone, config: gymConfig(t.business_type, t.settings) };
}

/** The caller's own person first, then the kids in their household. */
export async function listMyProfiles(tx: Tx, timezone: string, now = new Date()): Promise<MemberProfile[]> {
  const people = await tx.execute<{ id: string; first_name: string; last_name: string; dob: string | null; is_self: boolean }>(sql`
    select p.id, p.first_name, p.last_name, p.dob::text as dob, p.user_id = app_user() as is_self
    from person p
    where p.id = any(app_my_person_ids()) and p.erased_at is null
    order by (p.user_id = app_user()) desc nulls last, p.dob nulls first, p.first_name`);
  if (!people.length) return [];
  const ids = people.map((p) => p.id);
  const idList = sql`array[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}]`;
  const nowIso = now.toISOString();

  const [ranks, allRanks, attendance, promotions, benchmarks] = await Promise.all([
    tx.execute<{ person_id: string; track_id: string; track_name: string; rank_id: string; since_date: string; parent_id: string | null }>(sql`
      select mr.person_id, mr.track_id, tr.name as track_name, mr.current_rank_id as rank_id, mr.since_date::text as since_date, r.parent_rank_id as parent_id
      from member_rank mr join rank_track tr on tr.id = mr.track_id join rank r on r.id = mr.current_rank_id
      where mr.person_id = any(${idList})`),
    tx.execute<{ id: string; track_id: string; parent_id: string | null; order: number; name: string; color: string | null; min_classes: number | null }>(sql`
      select r.id, r.track_id, r.parent_rank_id as parent_id, r."order", r.name, r.color,
             (select rr.value from rank_requirement rr where rr.rank_id = r.id and rr.type = 'min_classes' limit 1) as min_classes
      from rank r
      where r.track_id in (select track_id from member_rank where person_id = any(${idList}))
      order by r."order"`),
    tx.execute<{ person_id: string; total: number; weeks: number[]; this_week: number[]; since_rank: number }>(sql`
      with a as (
        select a.person_id, a.checked_in_at,
               date_trunc('week', a.checked_in_at at time zone ${timezone}) as wk,
               extract(isodow from a.checked_in_at at time zone ${timezone})::int - 1 as dow
        from attendance a where a.person_id = any(${idList})
      ), cur as (select date_trunc('week', ${nowIso}::timestamptz at time zone ${timezone}) as wk)
      select p.id as person_id,
             (select count(*)::int from a where a.person_id = p.id) as total,
             array(select (select count(*)::int from a where a.person_id = p.id and a.wk = cur.wk - make_interval(weeks => g))
                   from generate_series(11, 0, -1) g) as weeks,
             array(select distinct dow from a where a.person_id = p.id and a.wk = cur.wk order by dow) as this_week,
             (select count(*)::int from a join member_rank mr on mr.person_id = a.person_id
               where a.person_id = p.id and a.checked_in_at >= mr.since_date) as since_rank
      from unnest(${idList}) as p(id), cur`),
    tx.execute<{ person_id: string; promoted_on: string; name: string; parent_name: string | null; notes: string | null }>(sql`
      select pe.person_id, pe.promoted_on::text as promoted_on, r.name, pr.name as parent_name, pe.notes
      from promotion_event pe join rank r on r.id = pe.to_rank_id left join rank pr on pr.id = r.parent_rank_id
      where pe.person_id = any(${idList}) order by pe.promoted_on desc limit 50`),
    tx.execute<{ person_id: string; id: string; name: string; unit: string; higher_is_better: boolean; category: string | null; value: string; recorded_at: string }>(sql`
      select br.person_id, b.id, b.name, b.unit, b.higher_is_better, b.category, br.value::text as value, br.recorded_at::text as recorded_at
      from benchmark b join benchmark_result br on br.benchmark_id = b.id
      where br.person_id = any(${idList}) order by b.category nulls last, b.name, br.recorded_at`),
  ]);

  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric" }).format(now));
  return people.map((p) => {
    const mr = ranks.find((r) => r.person_id === p.id);
    let rank: RankInfo | null = null;
    let nextRank: MemberProfile["nextRank"] = null;
    let classesNeeded: number | null = null;
    if (mr) {
      const trackRanks = allRanks.filter((r) => r.track_id === mr.track_id);
      const mains = trackRanks.filter((r) => !r.parent_id).sort((a, b) => a.order - b.order);
      const current = trackRanks.find((r) => r.id === mr.rank_id)!;
      const main = current.parent_id ? trackRanks.find((r) => r.id === current.parent_id)! : current;
      const stripes = current.parent_id ? current.order : 0;
      const stripeCount = trackRanks.filter((r) => r.parent_id === main.id).length;
      rank = { name: main.name, color: main.color, stripes, trackName: mr.track_name };
      const nextMain = mains.find((r) => r.order > main.order);
      const nextStep =
        stripes < stripeCount
          ? trackRanks.find((r) => r.parent_id === main.id && r.order === stripes + 1)
          : nextMain;
      if (nextStep) {
        nextRank = { name: nextStep.parent_id ? `Stripe ${nextStep.order}` : nextStep.name, color: nextStep.color };
        classesNeeded = nextStep.min_classes ?? DEFAULT_CLASSES_PER_STEP;
      }
    }
    const att = attendance.find((a) => a.person_id === p.id);
    const weekly = att?.weeks ?? Array(12).fill(0);
    // Streak: consecutive weeks with a class, counting back from this week
    // (or last week, if this week has nothing yet).
    let streak = 0;
    for (let i = weekly.length - 1; i >= 0; i--) {
      if (weekly[i]! > 0) streak++;
      else if (i === weekly.length - 1) continue;
      else break;
    }
    const bms = new Map<string, BenchmarkSummary>();
    for (const r of benchmarks.filter((b) => b.person_id === p.id)) {
      const v = Number(r.value);
      const cur = bms.get(r.id) ?? { id: r.id, name: r.name, unit: r.unit, higherIsBetter: r.higher_is_better, category: r.category, best: null, latest: null, history: [] };
      cur.history.push({ value: v, recordedAt: r.recorded_at });
      cur.latest = v;
      cur.best = cur.best === null ? v : r.higher_is_better ? Math.max(cur.best, v) : Math.min(cur.best, v);
      bms.set(r.id, cur);
    }
    const birthYear = p.dob ? Number(p.dob.slice(0, 4)) : null;
    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      initials: `${p.first_name[0] ?? ""}${p.last_name[0] ?? ""}`.toUpperCase(),
      age: birthYear && year - birthYear < 18 ? year - birthYear : null,
      isSelf: p.is_self === true,
      rank,
      nextRank,
      classesSinceRank: att?.since_rank ?? 0,
      classesNeeded,
      rankSince: mr?.since_date ?? null,
      totalClasses: att?.total ?? 0,
      streakWeeks: streak,
      thisWeek: att?.this_week ?? [],
      weekly,
      history: promotions
        .filter((e) => e.person_id === p.id)
        .map((e) => ({ date: e.promoted_on, label: e.notes === "Joined" ? "Joined" : `Promoted to ${e.parent_name ? `${e.parent_name}, ${e.name.split(" · ")[1] ?? e.name}` : e.name}` })),
      benchmarks: [...bms.values()],
    };
  });
}

/** Sessions in [from, to) with fullness, coach, minimum rank and my family's bookings. */
export async function listMemberSessions(tx: Tx, from: Date, to: Date, personIds: string[]): Promise<MemberSession[]> {
  const rows = await tx.execute<{
    id: string;
    starts_at: string;
    duration_min: number;
    status: MemberSession["status"];
    name: string;
    is_sparring: boolean;
    capacity: number | null;
    age_group: string | null;
    program_name: string | null;
    min_rank_name: string | null;
    min_rank_color: string | null;
    class_type_id: string;
    taken: number | null;
    waitlisted: number | null;
    coach_name: string | null;
  }>(sql`
    with s as (
      select s.id, s.starts_at, s.duration_min, s.status, s.class_type_id
      from class_session s
      where s.starts_at >= ${from.toISOString()} and s.starts_at < ${to.toISOString()} and s.status <> 'cancelled'
      order by s.starts_at limit 500
    )
    select s.id, s.starts_at::text as starts_at, s.duration_min, s.status, s.class_type_id,
           ct.name, ct.is_sparring, ct.capacity, pg.age_group::text as age_group, pg.name as program_name,
           mr.name as min_rank_name, mr.color as min_rank_color,
           st.taken, st.waitlisted, st.coach_name
    from s
    join class_type ct on ct.id = s.class_type_id
    left join program pg on pg.id = ct.program_id
    left join rank mr on mr.id = ct.min_rank_id
    left join app_session_stats(array(select id from s)) st on st.session_id = s.id
    order by s.starts_at, ct.name`);
  if (!rows.length) return [];

  const ids = personIds.length ? personIds : ["00000000-0000-0000-0000-000000000000"];
  const idList = sql`array[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}]`;
  const sessionList = sql`array[${sql.join(rows.map((r) => sql`${r.id}::uuid`), sql`, `)}]`;
  const typeIds = [...new Set(rows.map((r) => r.class_type_id))];
  const [bookings, eligibility] = await Promise.all([
    tx.execute<{ session_id: string; person_id: string; status: BookingStatus }>(sql`
      select session_id, person_id, status from booking where session_id = any(${sessionList}) and person_id = any(${idList})`),
    tx.execute<{ class_type_id: string; person_id: string; ok: boolean }>(sql`
      select ct.id as class_type_id, p.id as person_id, app_meets_min_rank(ct.id, p.id) as ok
      from unnest(array[${sql.join(typeIds.map((id) => sql`${id}::uuid`), sql`, `)}]) as ct(id), unnest(${idList}) as p(id)`),
  ]);

  return rows.map((r) => {
    const mine: Record<string, BookingStatus | null> = {};
    const eligible: Record<string, boolean> = {};
    for (const pid of personIds) {
      mine[pid] = bookings.find((b) => b.session_id === r.id && b.person_id === pid)?.status ?? null;
      eligible[pid] = eligibility.find((e) => e.class_type_id === r.class_type_id && e.person_id === pid)?.ok ?? true;
    }
    return {
      id: r.id,
      startsAt: new Date(r.starts_at).toISOString(),
      durationMin: r.duration_min,
      status: r.status,
      name: r.name,
      isSparring: r.is_sparring,
      ageGroup: r.age_group,
      programName: r.program_name,
      coachName: r.coach_name,
      capacity: r.capacity,
      taken: r.taken ?? 0,
      waitlisted: r.waitlisted ?? 0,
      minRank: r.min_rank_name ? { name: r.min_rank_name, color: r.min_rank_color } : null,
      mine,
      eligible,
    };
  });
}

export async function sessionRoster(tx: Tx, sessionId: string): Promise<RosterEntry[]> {
  const rows = await tx.execute<{
    display_name: string | null;
    initials: string | null;
    is_mine: boolean;
    is_minor: boolean;
    status: BookingStatus;
    rank_name: string | null;
    rank_color: string | null;
  }>(sql`select * from app_session_roster(${sessionId}::uuid)`);
  return rows.map((r) => ({
    displayName: r.display_name,
    initials: r.initials,
    isMine: r.is_mine,
    isMinor: r.is_minor,
    status: r.status,
    rankName: r.rank_name,
    rankColor: r.rank_color,
  }));
}

export async function memberAccount(tx: Tx): Promise<MemberAccount> {
  const [hh, ms] = await Promise.all([
    tx.execute<{ name: string; owner: string | null }>(sql`
      select name, billing_owner_person_id as owner from household where id = any(app_my_household_ids()) limit 1`),
    tx.execute<{ person_id: string; plan_name: string; price_cents: number; interval: string | null; type: string; status: string; start_date: string }>(sql`
      select m.person_id, mp.name as plan_name, mp.price_cents, mp.interval::text as interval, mp.type::text as type, m.status::text as status, m.start_date::text as start_date
      from membership m join membership_plan mp on mp.id = m.plan_id
      where m.person_id = any(app_my_person_ids())
      order by m.status = 'cancelled', m.start_date desc`),
  ]);
  return {
    household: hh[0] ? { name: hh[0].name, ownerId: hh[0].owner } : null,
    memberships: ms.map((m) => ({ personId: m.person_id, planName: m.plan_name, priceCents: m.price_cents, interval: m.interval, type: m.type, status: m.status, startDate: m.start_date })),
  };
}

// --- Writes -----------------------------------------------------------------

/** Postgres raises short codes from the booking functions; surface them as GymError. */
async function codes<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    let e: unknown = err;
    while (e && typeof e === "object") {
      const msg = (e as { message?: string }).message;
      if (msg && /^[a-z_]+$/.test(msg)) throw new GymError(msg);
      e = (e as { cause?: unknown }).cause;
    }
    throw err;
  }
}

export async function bookSession(tx: Tx, sessionId: string, personId: string): Promise<"booked" | "waitlisted"> {
  const rows = await codes(tx.execute<{ s: "booked" | "waitlisted" }>(sql`select app_book(${sessionId}::uuid, ${personId}::uuid) as s`));
  return rows[0]!.s;
}

export async function cancelBooking(tx: Tx, sessionId: string, personId: string): Promise<boolean> {
  const rows = await codes(tx.execute<{ ok: boolean }>(sql`select app_cancel_booking(${sessionId}::uuid, ${personId}::uuid) as ok`));
  return rows[0]!.ok;
}

export async function checkIn(tx: Tx, sessionId: string, personId: string, method: "app" | "qr" = "app"): Promise<void> {
  await codes(tx.execute(sql`select app_check_in(${sessionId}::uuid, ${personId}::uuid, ${method}::check_in_method)`));
}

/** A member logs a result for themselves (or a kid). RLS checks who. */
export async function logBenchmarkResult(tx: Tx, benchmarkId: string, personId: string, value: number): Promise<void> {
  if (!Number.isFinite(value) || value <= 0 || value > 99_999_999) throw new GymError("invalid_value");
  await codes(
    tx.execute(sql`
      insert into benchmark_result (id, tenant_id, benchmark_id, person_id, value)
      select gen_random_uuid(), app_tenant(), b.id, ${personId}::uuid, ${value}
      from benchmark b where b.id = ${benchmarkId}::uuid`),
  );
}

/** Messages for the codes above, in plain words for members. */
export const bookingErrors: Record<string, string> = {
  forbidden: "You can't book for that person.",
  not_found: "That class isn't on the schedule anymore.",
  session_closed: "That class was cancelled.",
  session_over: "That class has already finished.",
  session_full: "That class is full.",
  too_early: "Check-in opens an hour before class.",
  rank_required: "This class needs a higher rank. Ask your coach.",
  invalid_value: "That number doesn't look right.",
};
