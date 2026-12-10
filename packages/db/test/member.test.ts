// Member app: demo gyms per business type, booking rules, rosters, progress.
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { gymConfig } from "../src/business-types.ts";
import { withContext, type Db } from "../src/client.ts";
import { bookSession, cancelBooking, checkIn, getMemberGym, listMemberSessions, listMyProfiles, logBenchmarkResult, sessionRoster } from "../src/member.ts";
import * as s from "../src/schema/index.ts";
import { bjjPreset, fitnessPreset, muayThaiPreset, seedGym } from "../src/seed-data.ts";
import { GymError } from "../src/tenant.ts";
import { createKioskDevice, revokeAllKioskDevices, kioskCheckIn, kioskInfo, kioskRoster, kioskSearch, kioskSessions, revokeKioskDevice, withKiosk } from "../src/kiosk.ts";
import { deskCheckIn, deskRoster, deskSearch, deskSessions, deskUndoCheckIn } from "../src/desk.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

describe("business types", () => {
  test("defaults per type, overrides on top, progress follows features", () => {
    const mt = gymConfig("martial_arts", { terms: { rank: "Armband" } });
    assert.equal(mt.progress, "ranks");
    assert.equal(mt.terms.rank, "Armband");
    const fit = gymConfig("fitness", {});
    assert.equal(fit.progress, "benchmarks");
    assert.equal(fit.features.kids, false);
    const golf = gymConfig("golf", {});
    assert.equal(golf.terms.session, "tee time");
    assert.equal(golf.features.resourceBooking, true);
    assert.equal(gymConfig("fitness", { features: { benchmarks: false } }).progress, "attendance");
    assert.equal(gymConfig("nonsense", null).businessType, "other");
    assert.equal(gymConfig("fitness", { brandColor: "red; x" }).brandColor, null);
  });
});

describe("member app", { skip }, () => {
  const ownerSql = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const ownerDb: Db = drizzle(ownerSql, { schema: s });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema: s });
  const tag = uuidv7().slice(-8);
  const u = { maya: `mmaya-${tag}`, jordan: `mjordan-${tag}`, coach: `mcoach-${tag}`, desk: `mdesk-${tag}` };
  const now = new Date();
  const tenants: string[] = [];
  let mt = "";
  let fit = "";
  let maya = "";
  let leo = "";
  let jordan = "";
  const as = <T,>(userId: string, tenantId: string, fn: Parameters<typeof withContext<T>>[1]) => withContext({ tenantId, userId }, fn, app);

  before(async () => {
    for (const id of Object.values(u)) await ownerSql`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    mt = (await seedGym(ownerDb, muayThaiPreset, { slug: `mt-${tag}`, now, weeks: 2, members: [u.maya] })).tenantId;
    fit = (await seedGym(ownerDb, fitnessPreset, { slug: `fit-${tag}`, now, weeks: 1, members: [u.maya] })).tenantId;
    const bjj = (await seedGym(ownerDb, bjjPreset, { slug: `bjj-${tag}`, now, weeks: 1 })).tenantId;
    tenants.push(mt, fit, bjj);
    const pid = async (where: ReturnType<typeof ownerSql>) => (await ownerSql<{ id: string }[]>`select id from person where tenant_id = ${mt} and ${where}`)[0]!.id;
    maya = await pid(ownerSql`user_id = ${u.maya}`);
    leo = await pid(ownerSql`first_name = 'Leo'`);
    jordan = await pid(ownerSql`first_name = 'Jordan'`);
    await ownerSql`update person set user_id = ${u.jordan} where id = ${jordan}`;
    await ownerSql`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${mt}, ${u.jordan}, 'member'), (${uuidv7()}, ${mt}, ${u.coach}, 'coach'), (${uuidv7()}, ${mt}, ${u.desk}, 'front_desk')`;
  });

  after(async () => {
    for (const t of [
      "kiosk_device", "attendance", "booking", "class_session", "class_type", "promotion_event", "member_rank", "rank", "rank_track", "membership", "benchmark_result", "benchmark",
      "household_member", "household", "person_stage_event", "person", "membership_plan", "program", "discipline", "location", "role_assignment",
    ]) {
      await ownerSql.unsafe(`delete from ${t} where tenant_id = any($1)`, [tenants]);
    }
    await ownerSql`delete from tenant where id = any(${tenants})`;
    await ownerSql`delete from "user" where id in ${ownerSql(Object.values(u))}`;
    await ownerSql.end();
    await appSql.end();
  });

  /** A fresh future session with a given capacity and optional min rank. */
  async function makeSession(capacity: number, opts: { minRankName?: string; startsInMin?: number } = {}) {
    const [prog] = await ownerSql<{ id: string; discipline_id: string }[]>`select id, discipline_id from program where tenant_id = ${mt} and name = 'Adult Muay Thai'`;
    const [loc] = await ownerSql<{ id: string }[]>`select id from location where tenant_id = ${mt}`;
    const minRank = opts.minRankName
      ? (await ownerSql<{ id: string }[]>`select r.id from rank r join rank_track t on t.id = r.track_id where r.tenant_id = ${mt} and t.program_id = ${prog!.id} and r.name = ${opts.minRankName} and r.parent_rank_id is null`)[0]!.id
      : null;
    const ct = uuidv7();
    await ownerSql`insert into class_type (id, tenant_id, discipline_id, program_id, name, capacity, min_rank_id) values (${ct}, ${mt}, ${prog!.discipline_id}, ${prog!.id}, 'Test class', ${capacity}, ${minRank})`;
    const id = uuidv7();
    const starts = new Date(Date.now() + (opts.startsInMin ?? 180) * 60_000);
    await ownerSql`insert into class_session (id, tenant_id, class_type_id, location_id, starts_at, duration_min) values (${id}, ${mt}, ${ct}, ${loc!.id}, ${starts.toISOString()}, 60)`;
    return id;
  }

  test("member gym config comes from the business type", async () => {
    const g1 = await as(u.maya, mt, getMemberGym);
    const g2 = await as(u.maya, fit, getMemberGym);
    assert.equal(g1!.config.progress, "ranks");
    assert.equal(g1!.config.terms.rank, "Armband");
    assert.equal(g2!.config.progress, "benchmarks");
  });

  test("profiles: parent sees self first, then kids; ranks and streaks filled", async () => {
    const ps = await as(u.maya, mt, (tx) => listMyProfiles(tx, "America/Los_Angeles"));
    assert.equal(ps[0]!.firstName, "Maya");
    assert.equal(ps[0]!.isSelf, true);
    assert.deepEqual(ps.slice(1).map((p) => p.firstName).sort(), ["Leo", "Mia"]);
    assert.equal(ps[0]!.rank!.name, "Orange");
    assert.ok(ps[0]!.history.length >= 3);
    assert.equal(ps[0]!.weekly.length, 12);
    assert.ok(ps.every((p) => p.benchmarks.length === 0));
  });

  test("fitness gym: profiles carry benchmarks with bests; members can log their own", async () => {
    const [p] = await as(u.maya, fit, (tx) => listMyProfiles(tx, "America/Denver"));
    assert.equal(p!.rank, null);
    const squat = p!.benchmarks.find((b) => b.name === "Back Squat 1RM")!;
    assert.ok(squat.best! >= squat.history[0]!.value);
    const row = p!.benchmarks.find((b) => b.name === "2k Row")!;
    assert.equal(row.best, Math.min(...row.history.map((h) => h.value)), "lower is better for timed efforts");
    await as(u.maya, fit, (tx) => logBenchmarkResult(tx, squat.id, p!.id, squat.best! + 20));
    const [again] = await as(u.maya, fit, (tx) => listMyProfiles(tx, "America/Denver"));
    assert.equal(again!.benchmarks.find((b) => b.name === "Back Squat 1RM")!.best, squat.best! + 20);
  });

  test("booking fills the class, then waitlists; cancelling promotes the waitlist", async () => {
    const id = await makeSession(1);
    assert.equal(await as(u.maya, mt, (tx) => bookSession(tx, id, maya)), "booked");
    assert.equal(await as(u.maya, mt, (tx) => bookSession(tx, id, maya)), "booked", "idempotent");
    assert.equal(await as(u.jordan, mt, (tx) => bookSession(tx, id, jordan)), "waitlisted");
    const [before] = await as(u.jordan, mt, (tx) => listMemberSessions(tx, new Date(Date.now()), new Date(Date.now() + 86_400_000), [jordan]).then((r) => r.filter((x) => x.id === id)));
    assert.equal(before!.taken, 1);
    assert.equal(before!.waitlisted, 1);
    assert.equal(before!.mine[jordan], "waitlisted");
    assert.equal(before!.coachName, null);
    await as(u.maya, mt, (tx) => cancelBooking(tx, id, maya));
    const [st] = await ownerSql<{ status: string }[]>`select status from booking where session_id = ${id} and person_id = ${jordan}`;
    assert.equal(st!.status, "booked");
  });

  test("members can't book for someone outside their household", async () => {
    const id = await makeSession(10);
    await assert.rejects(as(u.jordan, mt, (tx) => bookSession(tx, id, maya)), (e: unknown) => e instanceof GymError && e.code === "forbidden");
    assert.equal(await as(u.maya, mt, (tx) => bookSession(tx, id, leo)), "booked", "parents book their kids");
  });

  test("minimum rank blocks members below it, but not staff", async () => {
    const id = await makeSession(10, { minRankName: "Black" });
    await assert.rejects(as(u.maya, mt, (tx) => bookSession(tx, id, maya)), (e: unknown) => e instanceof GymError && e.code === "rank_required");
    const [row] = await as(u.maya, mt, (tx) => listMemberSessions(tx, new Date(), new Date(Date.now() + 86_400_000), [maya]).then((r) => r.filter((x) => x.id === id)));
    assert.equal(row!.eligible[maya], false);
    assert.equal(row!.minRank!.name, "Black");
    assert.equal(await as(u.coach, mt, (tx) => bookSession(tx, id, maya)), "booked");
  });

  test("roster: names to members as first + initial, kids hidden unless family", async () => {
    const id = await makeSession(10);
    await as(u.maya, mt, (tx) => bookSession(tx, id, maya));
    await as(u.maya, mt, (tx) => bookSession(tx, id, leo));
    await as(u.jordan, mt, (tx) => bookSession(tx, id, jordan));
    const forJordan = await as(u.jordan, mt, (tx) => sessionRoster(tx, id));
    assert.equal(forJordan.length, 3);
    assert.ok(forJordan.some((r) => r.displayName === "Maya T."));
    assert.ok(forJordan.some((r) => r.isMinor && r.displayName === null && r.initials === null), "another family's kid stays anonymous");
    const forMaya = await as(u.maya, mt, (tx) => sessionRoster(tx, id));
    assert.ok(forMaya.some((r) => r.displayName === "Leo Torres" && r.isMine));
    const forCoach = await as(u.coach, mt, (tx) => sessionRoster(tx, id));
    assert.ok(forCoach.some((r) => r.displayName === "Leo Torres"));
    assert.ok(forJordan.find((r) => r.displayName === "Maya T.")!.rankName, "rank colour shown");
    await ownerSql`update tenant set settings = settings || '{"features":{"roster":false}}' where id = ${mt}`;
    assert.equal((await as(u.jordan, mt, (tx) => sessionRoster(tx, id))).length, 0, "gym can turn the roster off");
    assert.equal((await as(u.coach, mt, (tx) => sessionRoster(tx, id))).length, 3, "staff still see it");
    await ownerSql`update tenant set settings = settings - 'features' where id = ${mt}`;
  });

  test("check-in: opens an hour before, walk-ins get booked, records attendance once", async () => {
    const early = await makeSession(10, { startsInMin: 180 });
    await assert.rejects(as(u.maya, mt, (tx) => checkIn(tx, early, maya)), (e: unknown) => e instanceof GymError && e.code === "too_early");
    const soon = await makeSession(10, { startsInMin: 20 });
    await as(u.maya, mt, (tx) => checkIn(tx, soon, maya));
    await as(u.maya, mt, (tx) => checkIn(tx, soon, maya));
    const [n] = await ownerSql<{ n: number }[]>`select count(*)::int as n from attendance where session_id = ${soon}`;
    assert.equal(n!.n, 1);
    const [b] = await ownerSql<{ status: string }[]>`select status from booking where session_id = ${soon} and person_id = ${maya}`;
    assert.equal(b!.status, "attended");
  });

  test("another gym's member can't see or book this gym's sessions", async () => {
    const id = await makeSession(10);
    const rows = await as(u.maya, fit, (tx) => tx.execute<{ n: number }>(sql`select count(*)::int as n from class_session where id = ${id}`));
    assert.equal(rows[0]!.n, 0);
    await assert.rejects(as(u.maya, fit, (tx) => bookSession(tx, id, maya)));
  });

  test("front desk: classes with coach, roster with names, kiosk check-in and undo", async () => {
    const id = await makeSession(10, { startsInMin: 20 });
    const [coach] = await ownerSql<{ id: string }[]>`select id from person where tenant_id = ${mt} and user_id is null and first_name <> 'Leo' limit 1`;
    await ownerSql`update class_session set coach_person_id = ${coach!.id} where id = ${id}`;
    await as(u.maya, mt, (tx) => bookSession(tx, id, maya));
    await as(u.maya, mt, (tx) => bookSession(tx, id, leo));

    const from = new Date(Date.now() - 3600_000);
    const to = new Date(Date.now() + 3600_000);
    const list = await as(u.desk, mt, (tx) => deskSessions(tx, from, to));
    const mine = list.find((x) => x.id === id)!;
    assert.equal(mine.booked, 2);
    assert.equal(mine.checkedIn, 0);
    assert.equal(mine.coach!.id, coach!.id);

    // Staff see full names, kids included.
    const roster = await as(u.desk, mt, (tx) => deskRoster(tx, id));
    assert.deepEqual(roster.map((r) => r.firstName).sort(), ["Leo", "Maya"]);
    assert.equal(roster.find((r) => r.id === leo)!.isMinor, true);

    // Kiosk check-in: walk-in Jordan gets booked and checked in; members can't use the kiosk path.
    await as(u.desk, mt, (tx) => deskCheckIn(tx, id, jordan));
    await as(u.desk, mt, (tx) => deskCheckIn(tx, id, maya));
    await assert.rejects(as(u.maya, mt, (tx) => deskCheckIn(tx, id, maya)), (e: unknown) => e instanceof GymError && e.code === "forbidden");
    const after = await as(u.desk, mt, (tx) => deskRoster(tx, id));
    assert.equal(after.filter((r) => r.checkedInAt).length, 2);
    assert.equal(after[0]!.checkedInAt !== null, true, "checked-in people listed first");

    // Coaches can't undo (RLS); front desk can, and the booking goes back to booked.
    await assert.rejects(as(u.coach, mt, (tx) => deskUndoCheckIn(tx, id, maya)));
    await as(u.desk, mt, (tx) => deskUndoCheckIn(tx, id, maya));
    const undone = await as(u.desk, mt, (tx) => deskRoster(tx, id));
    const m = undone.find((r) => r.id === maya)!;
    assert.equal(m.checkedInAt, null);
    assert.equal(m.status, "booked");

    const found = await as(u.desk, mt, (tx) => deskSearch(tx, "maya"));
    assert.ok(found.some((p) => p.id === maya));
    assert.deepEqual(await as(u.desk, mt, (tx) => deskSearch(tx, "m")), []);
  });

  test("self check-in kiosk: device token only, short names, books walk-ins, revocable", async () => {
    const id = await makeSession(10, { startsInMin: 30 });
    const later = await makeSession(10, { startsInMin: 300 });
    await as(u.maya, mt, (tx) => bookSession(tx, id, maya));

    // Members and coaches can't create kiosks; front desk can.
    await assert.rejects(as(u.maya, mt, (tx) => createKioskDevice(tx, "x", u.maya)));
    const token = await as(u.desk, mt, (tx) => createKioskDevice(tx, "Front iPad", u.desk));
    const k = <T,>(fn: Parameters<typeof withKiosk<T>>[0]) => withKiosk(fn, app);

    assert.equal(await k((tx) => kioskInfo(tx, "nope-not-a-real-token-123456")), null);
    const info = await k((tx) => kioskInfo(tx, token));
    assert.equal(info!.deviceName, "Front iPad");

    const sessions = await k((tx) => kioskSessions(tx, token));
    assert.equal(sessions.find((x) => x.id === id)!.open, true);
    assert.equal(sessions.find((x) => x.id === later)!.open, false);

    const roster = await k((tx) => kioskRoster(tx, token, id));
    assert.equal(roster.length, 1);
    assert.match(roster[0]!.displayName, /^Maya [A-Z]\.$/);

    assert.equal(await k((tx) => kioskCheckIn(tx, token, id, maya)), "checked_in");
    assert.equal(await k((tx) => kioskCheckIn(tx, token, id, maya)), "already");
    // Walk-in found by search gets booked and checked in.
    const found = await k((tx) => kioskSearch(tx, token, "jor"));
    assert.ok(found.some((p) => p.id === jordan));
    assert.equal(await k((tx) => kioskCheckIn(tx, token, id, jordan)), "checked_in");
    await assert.rejects(k((tx) => kioskCheckIn(tx, token, later, maya)), (e: unknown) => e instanceof GymError && e.code === "too_early");

    const [att] = await ownerSql<{ n: number }[]>`select count(*)::int as n from attendance where session_id = ${id} and method = 'kiosk'`;
    assert.equal(att!.n, 2);
    const [log] = await ownerSql<{ actor: string }[]>`select actor_user_id as actor from audit_log where table_name = 'attendance' and tenant_id = ${mt} order by id desc limit 1`;
    assert.match(log!.actor, /^kiosk:/);

    // Another gym's session can't be reached with this token.
    const [other] = await ownerSql<{ id: string }[]>`select id from class_session where tenant_id = ${fit} limit 1`;
    await assert.rejects(k((tx) => kioskCheckIn(tx, token, other!.id, maya)));

    assert.equal(await as(u.desk, mt, (tx) => revokeKioskDevice(tx, token)), true);
    assert.equal(await k((tx) => kioskInfo(tx, token)), null);
    await assert.rejects(k((tx) => kioskSessions(tx, token)));
    const t2 = await as(u.desk, mt, (tx) => createKioskDevice(tx, "Link", u.desk));
    assert.equal(await as(u.desk, mt, revokeAllKioskDevices), 1);
    assert.equal(await k((tx) => kioskInfo(tx, t2)), null);
  });
});
