// Seed data + schedule query + readiness ping, against a real Postgres.
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withContext, type Db } from "../src/client.ts";
import { pingDb } from "../src/health.ts";
import { listSchedule, currentTenantTimezone } from "../src/schedule.ts";
import * as s from "../src/schema/index.ts";
import { seedPilotGym, zonedTime } from "../src/seed-data.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

describe("seed + schedule", { skip }, () => {
  const ownerSql = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const ownerDb: Db = drizzle(ownerSql, { schema: s });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema: s });
  const tag = uuidv7().slice(-8);
  const u = { owner: `seedowner-${tag}`, parent: `seedparent-${tag}`, outsider: `seedout-${tag}` };
  const now = new Date("2026-12-09T20:00:00Z"); // a Wednesday
  let tenantId = "";
  let otherTenant = "";

  before(async () => {
    for (const id of Object.values(u)) await ownerSql`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    const r = await seedPilotGym(ownerDb, { slug: `seed-${tag}`, now, weeks: 2, owners: [u.owner] });
    tenantId = r.tenantId;
    // Link the parent login to the seeded "Torres" adult (who has two kids).
    await ownerSql`update person set user_id = ${u.parent} where tenant_id = ${tenantId} and first_name = 'Maya' and last_name = 'Torres'`;
    await ownerSql`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${tenantId}, ${u.parent}, 'member')`;
    const other = await seedPilotGym(ownerDb, { slug: `seed2-${tag}`, now, weeks: 1, owners: [u.outsider] });
    otherTenant = other.tenantId;
  });

  after(async () => {
    const ids = [tenantId, otherTenant].filter(Boolean);
    for (const t of [
      "attendance", "booking", "class_session", "class_type", "promotion_event", "member_rank", "rank", "rank_track", "membership", "benchmark_result", "benchmark",
      "household_member", "household", "person_stage_event", "person", "membership_plan", "program", "discipline", "location", "role_assignment",
    ]) {
      await ownerSql.unsafe(`delete from ${t} where tenant_id = any($1)`, [ids]);
    }
    await ownerSql`delete from tenant where id = any(${ids})`;
    await ownerSql`delete from "user" where id in ${ownerSql(Object.values(u))}`;
    await ownerSql.end();
    await appSql.end();
  });

  test("seed refuses an existing slug", async () => {
    await assert.rejects(seedPilotGym(ownerDb, { slug: `seed-${tag}`, now }));
  });

  test("seeded counts look like a gym", async () => {
    const [c] = await ownerSql<{ people: number; sessions: number; ranks: number }[]>`
      select (select count(*)::int from person where tenant_id = ${tenantId}) as people,
             (select count(*)::int from class_session where tenant_id = ${tenantId}) as sessions,
             (select count(*)::int from member_rank where tenant_id = ${tenantId}) as ranks`;
    assert.equal(c!.people, 27); // 3 coaches, 16 adults, 5 kids, 3 leads
    assert.equal(c!.sessions, 36 + 72); // 2 weeks ahead + 8 weeks of history (half the timetable)
    assert.equal(c!.ranks, 21);
  });

  test("owner sees the week's sessions in order, with the gym timezone", async () => {
    const from = new Date("2026-12-07T00:00:00Z");
    const to = new Date("2026-12-14T00:00:00Z");
    const { rows, tz } = await withContext({ tenantId, userId: u.owner }, async (tx) => ({ rows: await listSchedule(tx, from, to), tz: await currentTenantTimezone(tx) }), app);
    assert.equal(tz, "America/Los_Angeles");
    assert.ok(rows.length >= 17, `got ${rows.length}`);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i]!.startsAt >= rows[i - 1]!.startsAt);
    assert.ok(rows.every((r) => r.startsAt >= from && r.startsAt < to));
  });

  test("parent sees their kids' bookings as myBookingStatus; strangers' bookings stay hidden", async () => {
    const rows = await withContext({ tenantId, userId: u.parent }, (tx) => listSchedule(tx, new Date("2026-12-07T00:00:00Z"), new Date("2026-12-21T00:00:00Z")), app);
    const mine = rows.filter((r) => r.myBookingStatus !== null);
    assert.ok(mine.length > 0, "parent should see own or kids' bookings");
    const kidsMine = mine.filter((r) => r.className === "Kids Muay Thai");
    assert.ok(kidsMine.length > 0, "kids' bookings show up for the parent");
    // Bookings in sessions where nobody in the family is booked must not leak through.
    const [visible] = await withContext({ tenantId, userId: u.parent }, (tx) => tx.execute<{ n: number }>(
      sql`select count(*)::int as n from booking where person_id <> all(app_my_person_ids())`), app);
    assert.equal(visible!.n, 0);
  });

  test("another gym's owner sees none of this gym's sessions", async () => {
    const rows = await withContext({ tenantId, userId: u.outsider }, (tx) => listSchedule(tx, new Date("2026-12-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z")), app);
    assert.equal(rows.length, 0);
  });

  test("zonedTime handles PST and PDT", () => {
    assert.equal(zonedTime(2026, 12, 9, 18, 0, "America/Los_Angeles").toISOString(), "2026-12-10T02:00:00.000Z");
    assert.equal(zonedTime(2026, 7, 9, 18, 0, "America/Los_Angeles").toISOString(), "2026-07-10T01:00:00.000Z");
  });

  test("pingDb is true when Postgres answers", async () => {
    assert.equal(await pingDb(3000, app), true);
  });

  test("pingDb is false (not a throw) when it can't connect", async () => {
    const bad = postgres("postgres://nobody@127.0.0.1:1/none", { max: 1, connect_timeout: 1 });
    assert.equal(await pingDb(2000, drizzle(bad, { schema: s })), false);
    await bad.end({ timeout: 0 });
  });
});
