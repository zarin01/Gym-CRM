import { sql } from "drizzle-orm";
import type { Tx } from "./client.ts";

export type ScheduleRow = {
  id: string;
  startsAt: Date;
  durationMin: number;
  status: "scheduled" | "cancelled" | "completed";
  className: string;
  classTypeId: string;
  locationId: string;
  locationName: string;
  capacity: number | null;
  isSparring: boolean;
  myBookingStatus: "booked" | "waitlisted" | "cancelled" | "no_show" | "attended" | null;
};

/** Longest range one schedule request may ask for. Keeps the query and payload small. */
export const MAX_SCHEDULE_DAYS = 31;

/**
 * Class sessions at the current gym (set by withContext) in [from, to).
 * Row-level security decides what the caller sees; myBookingStatus covers the
 * caller and the kids in their household (app_my_person_ids). If several of
 * them are booked, the most "active" status wins.
 */
export async function listSchedule(tx: Tx, from: Date, to: Date): Promise<ScheduleRow[]> {
  const rows = await tx.execute<{
    id: string;
    starts_at: Date | string;
    duration_min: number;
    status: ScheduleRow["status"];
    class_name: string;
    class_type_id: string;
    location_id: string;
    location_name: string;
    capacity: number | null;
    is_sparring: boolean;
    my_booking_status: ScheduleRow["myBookingStatus"];
  }>(sql`
    select s.id, s.starts_at, s.duration_min, s.status,
           ct.name as class_name, ct.id as class_type_id, ct.capacity, ct.is_sparring,
           l.id as location_id, l.name as location_name,
           (select b.status from booking b
             where b.session_id = s.id and b.person_id = any(app_my_person_ids())
             order by array_position(array['attended','booked','waitlisted','no_show','cancelled']::booking_status[], b.status)
             limit 1) as my_booking_status
    from class_session s
    join class_type ct on ct.id = s.class_type_id
    join location l on l.id = s.location_id
    where s.starts_at >= ${from.toISOString()} and s.starts_at < ${to.toISOString()}
    order by s.starts_at, ct.name
    limit 1000`);
  return rows.map((r) => ({
    id: r.id,
    startsAt: new Date(r.starts_at),
    durationMin: r.duration_min,
    status: r.status,
    className: r.class_name,
    classTypeId: r.class_type_id,
    locationId: r.location_id,
    locationName: r.location_name,
    capacity: r.capacity,
    isSparring: r.is_sparring,
    myBookingStatus: r.my_booking_status,
  }));
}

/** The current gym's timezone, or null if the caller can't see it. */
export async function currentTenantTimezone(tx: Tx): Promise<string | null> {
  const rows = await tx.execute<{ timezone: string }>(sql`select timezone from tenant where id = app_tenant()`);
  return rows[0]?.timezone ?? null;
}
