// Front desk (kiosk) reads and writes. Staff only: RLS lets owner, admin,
// front desk and coach read every booking and person in the gym, and
// app_check_in() accepts the 'kiosk' method only from those roles.
import { sql } from "drizzle-orm";
import type { Tx } from "./client.ts";
import type { BookingStatus } from "./member.ts";
import { GymError } from "./tenant.ts";

export const DESK_ROLES = ["owner", "admin", "front_desk", "coach"] as const;

export type DeskRank = { name: string; color: string | null; stripes: number };

export type DeskSession = {
  id: string;
  startsAt: string;
  durationMin: number;
  name: string;
  programName: string | null;
  ageGroup: string | null;
  capacity: number | null;
  booked: number;
  checkedIn: number;
  waitlisted: number;
  minRank: { name: string; color: string | null } | null;
  coach: { id: string; name: string; photoUrl: string | null } | null;
};

export type DeskPerson = {
  id: string;
  firstName: string;
  lastName: string;
  photoUrl: string | null;
  phone: string | null;
  stage: "lead" | "trial" | "member" | "former";
  isMinor: boolean;
  rank: DeskRank | null;
  membership: string | null;
  membershipStatus: "active" | "on_hold" | "pending_cancel" | "cancelled" | null;
};

export type DeskRosterEntry = DeskPerson & {
  status: BookingStatus;
  isTrial: boolean;
  checkedInAt: string | null;
};

/** Sessions starting in [from, to) with counts and the lead coach. */
export async function deskSessions(tx: Tx, from: Date, to: Date): Promise<DeskSession[]> {
  const rows = await tx.execute<{
    id: string;
    starts_at: string;
    duration_min: number;
    name: string;
    program_name: string | null;
    age_group: string | null;
    capacity: number | null;
    booked: number;
    checked_in: number;
    waitlisted: number;
    min_rank_name: string | null;
    min_rank_color: string | null;
    coach_id: string | null;
    coach_first: string | null;
    coach_last: string | null;
    coach_photo: string | null;
  }>(sql`
    select s.id, s.starts_at::text as starts_at, s.duration_min, ct.name, pg.name as program_name, pg.age_group::text as age_group, ct.capacity,
           (select count(*)::int from booking b where b.session_id = s.id and b.status in ('booked', 'attended')) as booked,
           (select count(*)::int from attendance a where a.session_id = s.id) as checked_in,
           (select count(*)::int from booking b where b.session_id = s.id and b.status = 'waitlisted') as waitlisted,
           mr.name as min_rank_name, mr.color as min_rank_color,
           c.id as coach_id, c.first_name as coach_first, c.last_name as coach_last, c.photo_url as coach_photo
    from class_session s
    join class_type ct on ct.id = s.class_type_id
    left join program pg on pg.id = ct.program_id
    left join rank mr on mr.id = ct.min_rank_id
    left join person c on c.id = s.coach_person_id
    where s.starts_at >= ${from.toISOString()} and s.starts_at < ${to.toISOString()} and s.status <> 'cancelled'
    order by s.starts_at, ct.name
    limit 200`);
  return rows.map((r) => ({
    id: r.id,
    startsAt: new Date(r.starts_at).toISOString(),
    durationMin: r.duration_min,
    name: r.name,
    programName: r.program_name,
    ageGroup: r.age_group,
    capacity: r.capacity,
    booked: r.booked,
    checkedIn: r.checked_in,
    waitlisted: r.waitlisted,
    minRank: r.min_rank_name ? { name: r.min_rank_name, color: r.min_rank_color } : null,
    coach: r.coach_id ? { id: r.coach_id, name: `${r.coach_first} ${r.coach_last}`, photoUrl: r.coach_photo } : null,
  }));
}

// Person columns shared by roster and search: rank (belt + stripes for child ranks) and newest membership.
const personCols = sql`
  p.id, p.first_name, p.last_name, p.photo_url, p.phone, p.lifecycle_stage::text as stage,
  coalesce(p.dob > current_date - interval '18 years', false) as is_minor,
  rk.name as rank_name, rk.color as rank_color, coalesce(rk.stripes, 0) as stripes,
  ms.plan_name as membership, ms.status as membership_status`;
const personJoins = sql`
  left join lateral (
    select coalesce(pr.name, r.name) as name, coalesce(pr.color, r.color) as color,
           case when r.parent_rank_id is null then 0
                else (select count(*)::int from rank c where c.parent_rank_id = r.parent_rank_id and c."order" <= r."order") end as stripes
    from member_rank m join rank r on r.id = m.current_rank_id left join rank pr on pr.id = r.parent_rank_id
    where m.person_id = p.id order by m.since_date desc limit 1
  ) rk on true
  left join lateral (
    select mp.name as plan_name, m.status::text as status
    from membership m join membership_plan mp on mp.id = m.plan_id
    where m.person_id = p.id order by m.status = 'cancelled', m.start_date desc limit 1
  ) ms on true`;

type PersonRow = {
  id: string;
  first_name: string;
  last_name: string;
  photo_url: string | null;
  phone: string | null;
  stage: DeskPerson["stage"];
  is_minor: boolean;
  rank_name: string | null;
  rank_color: string | null;
  stripes: number;
  membership: string | null;
  membership_status: DeskPerson["membershipStatus"];
};

function toPerson(r: PersonRow): DeskPerson {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    photoUrl: r.photo_url,
    phone: r.phone,
    stage: r.stage,
    isMinor: r.is_minor,
    rank: r.rank_name ? { name: r.rank_name, color: r.rank_color, stripes: r.stripes } : null,
    membership: r.membership,
    membershipStatus: r.membership_status,
  };
}

/** Everyone booked, waitlisted or checked in for a session. Checked in first, then by name. */
export async function deskRoster(tx: Tx, sessionId: string): Promise<DeskRosterEntry[]> {
  const rows = await tx.execute<PersonRow & { status: BookingStatus; is_trial: boolean; checked_in_at: string | null }>(sql`
    select ${personCols}, b.status, b.is_trial, a.checked_in_at::text as checked_in_at
    from booking b
    join person p on p.id = b.person_id
    left join attendance a on a.session_id = b.session_id and a.person_id = b.person_id
    ${personJoins}
    where b.session_id = ${sessionId}::uuid and b.status <> 'cancelled' and p.erased_at is null
    order by (a.checked_in_at is null), b.status = 'waitlisted', p.first_name, p.last_name`);
  return rows.map((r) => ({
    ...toPerson(r),
    status: r.status,
    isTrial: r.is_trial,
    checkedInAt: r.checked_in_at ? new Date(r.checked_in_at).toISOString() : null,
  }));
}

/** Find people to check in by name or phone digits. Leads and former members included. */
export async function deskSearch(tx: Tx, query: string): Promise<DeskPerson[]> {
  const q = query.trim().slice(0, 60);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, "");
  const rows = await tx.execute<PersonRow>(sql`
    select ${personCols}
    from person p
    ${personJoins}
    where p.erased_at is null
      and (p.first_name || ' ' || p.last_name ilike ${like}
           or (${digits.length >= 3} and regexp_replace(coalesce(p.phone, ''), '\\D', '', 'g') like ${`%${digits}%`}))
    order by p.lifecycle_stage = 'former', p.first_name, p.last_name
    limit 20`);
  return rows.map(toPerson);
}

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

/** Check someone in at the desk. Books them first if there's room. */
export async function deskCheckIn(tx: Tx, sessionId: string, personId: string): Promise<void> {
  await codes(tx.execute(sql`select app_check_in(${sessionId}::uuid, ${personId}::uuid, 'kiosk'::check_in_method)`));
}

/** Undo a check-in tapped by mistake. Owner, admin and front desk only (RLS). */
export async function deskUndoCheckIn(tx: Tx, sessionId: string, personId: string): Promise<void> {
  const gone = await tx.execute(sql`
    delete from attendance where session_id = ${sessionId}::uuid and person_id = ${personId}::uuid returning id`);
  if (!gone.length) throw new GymError("forbidden");
  await tx.execute(sql`
    update booking set status = 'booked', updated_at = now()
    where session_id = ${sessionId}::uuid and person_id = ${personId}::uuid and status = 'attended'`);
}
