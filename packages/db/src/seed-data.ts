// Fake but realistic data for the pilot gym (3 Lions Muay Thai) so local dev,
// staging and screenshots look like a real gym. Every name is made up and
// every email is on example.com (reserved, never delivers).
import type { Db } from "./client.ts";
import * as s from "./schema/index.ts";
import { uuidv7 } from "./uuid.ts";

export type SeedOptions = {
  slug?: string;
  name?: string;
  /** Weeks of class sessions to create, starting from the Monday of `now`'s week. */
  weeks?: number;
  now?: Date;
  /** Existing login ids to give roles at the gym (sign up first, then seed). */
  owners?: string[];
};

export type SeedResult = { tenantId: string; slug: string; people: number; sessions: number; bookings: number };

// Weekly timetable: [weekday 1=Mon..6=Sat, local hour, minute, class key, minutes]
const TIMETABLE: [number, number, number, keyof typeof CLASSES, number][] = [
  [1, 6, 0, "adultAm", 60], [1, 16, 30, "kids", 45], [1, 18, 0, "adult", 60], [1, 19, 15, "sparring", 60],
  [2, 12, 0, "adult", 60], [2, 16, 30, "kids", 45], [2, 18, 0, "adult", 60],
  [3, 6, 0, "adultAm", 60], [3, 16, 30, "kids", 45], [3, 18, 0, "adult", 60], [3, 19, 15, "sparring", 60],
  [4, 12, 0, "adult", 60], [4, 16, 30, "kids", 45], [4, 18, 0, "adult", 60],
  [5, 6, 0, "adultAm", 60], [5, 17, 30, "adult", 60],
  [6, 9, 0, "kids", 45], [6, 10, 0, "adult", 90],
];

const CLASSES = {
  adult: { name: "Adult Muay Thai", program: "adult", capacity: 30, isSparring: false },
  adultAm: { name: "Early Bird Muay Thai", program: "adult", capacity: 20, isSparring: false },
  sparring: { name: "Sparring", program: "adult", capacity: 16, isSparring: true },
  kids: { name: "Kids Muay Thai", program: "kids", capacity: 20, isSparring: false },
} as const;

const ADULTS = [
  ["Maya", "Torres"], ["Jordan", "Kim"], ["Sam", "Okafor"], ["Riley", "Nguyen"], ["Alex", "Petrov"], ["Casey", "Brooks"],
  ["Devon", "Shah"], ["Morgan", "Lee"], ["Taylor", "Reyes"], ["Jamie", "Clarke"], ["Avery", "Haddad"], ["Quinn", "Larsen"],
  ["Rowan", "Ito"], ["Skyler", "Mensah"], ["Drew", "Novak"], ["Harper", "Silva"],
] as const;
// [parent index in ADULTS, kid first name, birth year]
const KIDS = [[0, "Leo", 2016], [0, "Mia", 2018], [3, "Kai", 2015], [7, "Zoe", 2017], [10, "Eli", 2019]] as const;
const LEADS = [["Parker", "Diaz", "trial"], ["Emerson", "Wright", "lead"], ["Reese", "Moreau", "lead"]] as const;

// Armband ladder placeholder (Zarin to confirm 3 Lions' real colours).
const ADULT_RANKS = ["White", "Yellow", "Orange", "Green", "Blue", "Purple", "Brown", "Red", "Black"];
const KIDS_RANKS = ["White", "White/Yellow", "Yellow", "Yellow/Orange", "Orange", "Orange/Green", "Green"];

/** Wall-clock time in a timezone → UTC Date (handles DST by checking the offset at that instant). */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - t;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

/**
 * Creates the gym and its data in one transaction. Must run as the owner role
 * (tenant creation happens before any tenant context exists). Throws if the
 * slug is taken, so it never touches an existing gym.
 */
export async function seedPilotGym(db: Db, opts: SeedOptions = {}): Promise<SeedResult> {
  const slug = opts.slug ?? "3lions";
  const now = opts.now ?? new Date();
  const weeks = opts.weeks ?? 3;
  const timezone = "America/Los_Angeles";

  return db.transaction(async (tx) => {
    const [t] = await tx.insert(s.tenant).values({ name: opts.name ?? "3 Lions Muay Thai", slug, timezone }).returning();
    const tenantId = t!.id;
    for (const userId of opts.owners ?? []) await tx.insert(s.roleAssignment).values({ tenantId, userId, role: "owner" });

    const [loc] = await tx.insert(s.location).values({ tenantId, name: "3 Lions Main", address: "123 Example St (fake)", timezone }).returning();
    const [mt] = await tx.insert(s.discipline).values({ tenantId, name: "Muay Thai", family: "striking" }).returning();
    const [adultProg, kidsProg] = await tx
      .insert(s.program)
      .values([
        { tenantId, disciplineId: mt!.id, locationId: loc!.id, name: "Adult Muay Thai", ageGroup: "adults" },
        { tenantId, disciplineId: mt!.id, locationId: loc!.id, name: "Kids Muay Thai", ageGroup: "kids" },
      ])
      .returning();
    const progs = { adult: adultProg!, kids: kidsProg! };

    const [unlimited, kidsPlan, punch] = await tx
      .insert(s.membershipPlan)
      .values([
        { tenantId, name: "Unlimited Adult", type: "recurring", priceCents: 17900, interval: "month" },
        { tenantId, name: "Kids Program", type: "recurring", priceCents: 14900, interval: "month" },
        { tenantId, name: "10-Class Punch Card", type: "punch_card", priceCents: 20000, credits: 10 },
        { tenantId, name: "Drop-in", type: "drop_in", priceCents: 2500 },
      ])
      .returning();

    // Rank ladders
    const tracks: Record<"adult" | "kids", { id: string; ranks: string[] }> = { adult: { id: "", ranks: [] }, kids: { id: "", ranks: [] } };
    for (const [key, names] of [["adult", ADULT_RANKS], ["kids", KIDS_RANKS]] as const) {
      const p = progs[key];
      const [track] = await tx
        .insert(s.rankTrack)
        .values({ tenantId, disciplineId: mt!.id, programId: p.id, name: p.name, audience: key === "kids" ? "kids" : "adult", presetSource: "muay_thai_armband" })
        .returning();
      const ranks = await tx
        .insert(s.rank)
        .values(names.map((name, i) => ({ tenantId, trackId: track!.id, order: i + 1, name })))
        .returning();
      tracks[key] = { id: track!.id, ranks: ranks.map((r) => r.id) };
    }

    // Class types and sessions
    const classTypes: Record<string, string> = {};
    for (const [key, c] of Object.entries(CLASSES)) {
      const [ct] = await tx
        .insert(s.classType)
        .values({ tenantId, disciplineId: mt!.id, programId: progs[c.program].id, name: c.name, capacity: c.capacity, isSparring: c.isSparring, trialAllowed: !c.isSparring })
        .returning();
      classTypes[key] = ct!.id;
    }
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
    const sessionRows: (typeof s.classSession.$inferInsert)[] = [];
    for (let w = 0; w < weeks; w++) {
      for (const [weekday, hour, minute, key, durationMin] of TIMETABLE) {
        const d = new Date(monday.getTime() + ((w * 7 + weekday - 1) * 86_400_000));
        const startsAt = zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, minute, timezone);
        sessionRows.push({ id: uuidv7(), tenantId, classTypeId: classTypes[key]!, locationId: loc!.id, startsAt, durationMin, status: startsAt < now ? "completed" : "scheduled" });
      }
    }
    await tx.insert(s.classSession).values(sessionRows);

    // People
    const year = now.getUTCFullYear();
    const adults = await tx
      .insert(s.person)
      .values(
        ADULTS.map(([firstName, lastName], i) => ({
          tenantId,
          firstName,
          lastName,
          email: `${firstName}.${lastName}@example.com`.toLowerCase(),
          phone: `555-01${String(i).padStart(2, "0")}`,
          dob: `${year - 22 - ((i * 7) % 25)}-0${(i % 9) + 1}-15`,
          lifecycleStage: i === ADULTS.length - 1 ? ("former" as const) : ("member" as const),
          homeLocationId: loc!.id,
        })),
      )
      .returning();
    const kids = await tx
      .insert(s.person)
      .values(KIDS.map(([parent, firstName, born]) => ({ tenantId, firstName, lastName: ADULTS[parent]![1], dob: `${born}-06-01`, lifecycleStage: "member" as const, homeLocationId: loc!.id })))
      .returning();
    const leads = await tx
      .insert(s.person)
      .values(LEADS.map(([firstName, lastName, stage]) => ({ tenantId, firstName, lastName, email: `${firstName}.${lastName}@example.com`.toLowerCase(), lifecycleStage: stage, homeLocationId: loc!.id })))
      .returning();
    await tx.insert(s.personStageEvent).values([
      ...adults.map((p) => ({ tenantId, personId: p.id, fromStage: "lead" as const, toStage: "member" as const, source: "seed" })),
      ...leads.map((p) => ({ tenantId, personId: p.id, fromStage: null, toStage: p.lifecycleStage, source: "website" })),
    ]);

    // Households for families with kids
    const parents = [...new Set(KIDS.map(([p]) => p))];
    for (const pi of parents) {
      const parent = adults[pi]!;
      const [hh] = await tx.insert(s.household).values({ tenantId, name: `${parent.lastName} family`, billingOwnerPersonId: parent.id }).returning();
      const myKids = kids.filter((_, k) => KIDS[k]![0] === pi);
      await tx.insert(s.householdMember).values([
        { tenantId, householdId: hh!.id, personId: parent.id, relation: "self" },
        ...myKids.map((k) => ({ tenantId, householdId: hh!.id, personId: k.id, relation: "child" as const })),
      ]);
      await tx.insert(s.membership).values(myKids.map((k) => ({ tenantId, personId: k.id, planId: kidsPlan!.id, householdId: hh!.id, startDate: `${year}-01-10` })));
    }

    // Memberships: a mix of states that the dashboard should show
    const statuses = ["active", "active", "active", "active", "on_hold", "pending_cancel"] as const;
    await tx.insert(s.membership).values(
      adults.map((p, i) => ({
        tenantId,
        personId: p.id,
        planId: i % 5 === 4 ? punch!.id : unlimited!.id,
        status: p.lifecycleStage === "former" ? ("cancelled" as const) : statuses[i % statuses.length]!,
        startDate: `${year - (i % 3)}-0${(i % 9) + 1}-01`,
        cancelEffectiveAt: p.lifecycleStage === "former" ? `${year}-01-31` : null,
      })),
    );

    // Ranks
    await tx.insert(s.memberRank).values([
      ...adults.map((p, i) => ({ tenantId, personId: p.id, trackId: tracks.adult.id, currentRankId: tracks.adult.ranks[i % 6]!, sinceDate: `${year}-0${(i % 9) + 1}-01` })),
      ...kids.map((p, i) => ({ tenantId, personId: p.id, trackId: tracks.kids.id, currentRankId: tracks.kids.ranks[i % 5]!, sinceDate: `${year}-03-01` })),
    ]);

    // Bookings and attendance: past sessions attended (some no-shows), upcoming booked
    const active = adults.filter((p) => p.lifecycleStage === "member");
    const bookingRows: (typeof s.booking.$inferInsert)[] = [];
    const attendanceRows: (typeof s.attendance.$inferInsert)[] = [];
    sessionRows.forEach((sess, si) => {
      const isKids = sess.classTypeId === classTypes.kids;
      const pool = isKids ? kids : active;
      const n = Math.min(pool.length, isKids ? 3 : 6);
      for (let k = 0; k < n; k++) {
        const person = pool[(si * 3 + k) % pool.length]!;
        const past = sess.status === "completed";
        const noShow = past && (si + k) % 11 === 0;
        bookingRows.push({ tenantId, sessionId: sess.id!, personId: person.id, status: past ? (noShow ? "no_show" : "attended") : "booked" });
        if (past && !noShow) attendanceRows.push({ tenantId, sessionId: sess.id!, personId: person.id, checkedInAt: sess.startsAt as Date, method: k % 2 ? "qr" : "kiosk" });
      }
    });
    // Trial booking for the trial lead in the next adult class
    const nextAdult = sessionRows.find((x) => x.classTypeId === classTypes.adult && x.status === "scheduled");
    if (nextAdult) bookingRows.push({ tenantId, sessionId: nextAdult.id!, personId: leads[0]!.id, status: "booked", isTrial: true });
    if (bookingRows.length) await tx.insert(s.booking).values(bookingRows);
    if (attendanceRows.length) await tx.insert(s.attendance).values(attendanceRows);

    return { tenantId, slug, people: adults.length + kids.length + leads.length, sessions: sessionRows.length, bookings: bookingRows.length };
  });
}
