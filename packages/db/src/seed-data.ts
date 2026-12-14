// Fake but realistic demo gyms so local dev, staging and demos look like real
// businesses. One generic seeder plus a preset per kind of gym: adding a new
// vertical is a new preset, not new seeding code. Every name is made up and
// every email is on example.com (reserved, never delivers).
import { eq, and } from "drizzle-orm";
import type { BusinessType, DisciplineFamily, GymSettings } from "./business-types.ts";
import type { Db } from "./client.ts";
import * as s from "./schema/index.ts";
import { zonedTime } from "./time.ts";
import { uuidv7 } from "./uuid.ts";

export { zonedTime };

export type SeedOptions = {
  slug?: string;
  name?: string;
  /** Weeks of class sessions to create, starting from the Monday of `now`'s week. */
  weeks?: number;
  now?: Date;
  /** Existing login ids to give the owner role at the gym (sign up first, then seed). */
  owners?: string[];
  /** Existing login ids to link to the demo member (Maya Torres) so they can use the member app. */
  members?: string[];
};

export type SeedResult = { tenantId: string; slug: string; people: number; sessions: number; bookings: number };

type ClassDef = {
  name: string;
  program: string;
  capacity: number;
  isSparring?: boolean;
  coach: number;
  /** Index into the program's main ranks: lowest rank allowed to book. */
  minRank?: number;
};
type RankDef = { name: string; color: string; stripes?: number };

export type GymPreset = {
  key: string;
  slug: string;
  name: string;
  businessType: BusinessType;
  timezone: string;
  locationName: string;
  settings: GymSettings;
  disciplines: Record<string, { name: string; family: DisciplineFamily }>;
  programs: Record<string, { name: string; discipline: string; ageGroup: "kids" | "teens" | "adults" | "all" }>;
  classes: Record<string, ClassDef>;
  /** [weekday 1=Mon..7=Sun, local hour, minute, class key, minutes] */
  timetable: [number, number, number, string, number][];
  coaches: [string, string][];
  plans: { key: "adult" | "kids" | "punch" | "dropIn"; name: string; type: "recurring" | "punch_card" | "drop_in"; priceCents: number; interval?: "month"; credits?: number }[];
  /** Rank ladders by program key. Omit for gyms without ranks. */
  ranks?: Record<string, { ranks: RankDef[]; presetSource: string }>;
  /** Benchmarks members track. Omit for gyms without them. */
  benchmarks?: { name: string; unit: (typeof s.benchmarkUnit.enumValues)[number]; higherIsBetter: boolean; category: string; start: number; step: number }[];
  /** Offset into ADULTS so each gym has a different crowd (Maya is always first). */
  crowdOffset: number;
  /** Whether kids and households are seeded. */
  kids: boolean;
};

const ADULTS = [
  ["Maya", "Torres"], ["Jordan", "Kim"], ["Sam", "Okafor"], ["Riley", "Nguyen"], ["Alex", "Petrov"], ["Casey", "Brooks"],
  ["Devon", "Shah"], ["Morgan", "Lee"], ["Taylor", "Reyes"], ["Jamie", "Clarke"], ["Avery", "Haddad"], ["Quinn", "Larsen"],
  ["Rowan", "Ito"], ["Skyler", "Mensah"], ["Drew", "Novak"], ["Harper", "Silva"],
  ["Blake", "Moreno"], ["Logan", "Adeyemi"], ["Emery", "Fischer"], ["Finley", "Costa"], ["Hayden", "Park"], ["Jules", "Dubois"],
] as const;
const CROWD = 16;
// [parent index in the gym's crowd, kid first name, birth year]
const KIDS = [[0, "Leo", 2016], [0, "Mia", 2018], [3, "Kai", 2015], [7, "Zoe", 2017], [10, "Eli", 2019]] as const;
const LEADS = [["Parker", "Diaz", "trial"], ["Emerson", "Wright", "lead"], ["Reese", "Moreau", "lead"]] as const;

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

// Armband ladder placeholder (Zarin to confirm 3 Lions' real colours).
const ARMBANDS: RankDef[] = [
  { name: "White", color: "#f4f4f5" }, { name: "Yellow", color: "#facc15" }, { name: "Orange", color: "#fb923c" },
  { name: "Green", color: "#22c55e" }, { name: "Blue", color: "#3b82f6" }, { name: "Purple", color: "#a855f7" },
  { name: "Brown", color: "#92400e" }, { name: "Red", color: "#dc2626" }, { name: "Black", color: "#18181b" },
];
const KIDS_ARMBANDS: RankDef[] = [
  { name: "White", color: "#f4f4f5" }, { name: "White/Yellow", color: "#fde68a" }, { name: "Yellow", color: "#facc15" },
  { name: "Yellow/Orange", color: "#fdba74" }, { name: "Orange", color: "#fb923c" }, { name: "Orange/Green", color: "#86efac" },
  { name: "Green", color: "#22c55e" },
];

export const muayThaiPreset: GymPreset = {
  key: "muay_thai",
  slug: "3lions",
  name: "3 Lions Muay Thai",
  businessType: "martial_arts",
  timezone: "America/Los_Angeles",
  locationName: "3 Lions Main",
  settings: { announcement: "Holiday schedule: no classes Dec 25. Open mat Dec 26 at 10am.", terms: { rank: "Armband" } },
  disciplines: { mt: { name: "Muay Thai", family: "striking" } },
  programs: {
    adult: { name: "Adult Muay Thai", discipline: "mt", ageGroup: "adults" },
    kids: { name: "Kids Muay Thai", discipline: "mt", ageGroup: "kids" },
  },
  classes: {
    adult: { name: "Adult Muay Thai", program: "adult", capacity: 30, coach: 0 },
    adultAm: { name: "Early Bird Muay Thai", program: "adult", capacity: 20, coach: 1 },
    sparring: { name: "Sparring", program: "adult", capacity: 16, isSparring: true, coach: 1, minRank: 3 },
    kids: { name: "Kids Muay Thai", program: "kids", capacity: 20, coach: 2 },
  },
  timetable: [
    [1, 6, 0, "adultAm", 60], [1, 16, 30, "kids", 45], [1, 18, 0, "adult", 60], [1, 19, 15, "sparring", 60],
    [2, 12, 0, "adult", 60], [2, 16, 30, "kids", 45], [2, 18, 0, "adult", 60],
    [3, 6, 0, "adultAm", 60], [3, 16, 30, "kids", 45], [3, 18, 0, "adult", 60], [3, 19, 15, "sparring", 60],
    [4, 12, 0, "adult", 60], [4, 16, 30, "kids", 45], [4, 18, 0, "adult", 60],
    [5, 6, 0, "adultAm", 60], [5, 17, 30, "adult", 60],
    [6, 9, 0, "kids", 45], [6, 10, 0, "adult", 90],
  ],
  coaches: [["Dan", "Whitaker"], ["Sam", "Kowalski"], ["Priya", "Raman"]],
  plans: [
    { key: "adult", name: "Unlimited Adult", type: "recurring", priceCents: 17900, interval: "month" },
    { key: "kids", name: "Kids Program", type: "recurring", priceCents: 14900, interval: "month" },
    { key: "punch", name: "10-Class Punch Card", type: "punch_card", priceCents: 20000, credits: 10 },
    { key: "dropIn", name: "Drop-in", type: "drop_in", priceCents: 2500 },
  ],
  ranks: {
    adult: { ranks: ARMBANDS, presetSource: "muay_thai_armband" },
    kids: { ranks: KIDS_ARMBANDS, presetSource: "muay_thai_armband" },
  },
  crowdOffset: 0,
  kids: true,
};

const BELTS: RankDef[] = [
  { name: "White", color: "#f4f4f5", stripes: 4 }, { name: "Blue", color: "#2563eb", stripes: 4 },
  { name: "Purple", color: "#7e22ce", stripes: 4 }, { name: "Brown", color: "#78350f", stripes: 4 }, { name: "Black", color: "#18181b" },
];
const KIDS_BELTS: RankDef[] = [
  { name: "White", color: "#f4f4f5", stripes: 4 }, { name: "Grey/White", color: "#d4d4d8", stripes: 4 }, { name: "Grey", color: "#a1a1aa", stripes: 4 },
  { name: "Yellow", color: "#facc15", stripes: 4 }, { name: "Orange", color: "#fb923c", stripes: 4 }, { name: "Green", color: "#22c55e", stripes: 4 },
];

export const bjjPreset: GymPreset = {
  key: "bjj",
  slug: "tidewater-bjj",
  name: "Tidewater Jiu-Jitsu",
  businessType: "martial_arts",
  timezone: "America/Denver",
  locationName: "Tidewater Academy",
  settings: { announcement: "In-house tournament Jan 17. Sign-up sheet is at the front desk.", brandColor: "#2563eb" },
  disciplines: { bjj: { name: "Brazilian Jiu-Jitsu", family: "grappling" } },
  programs: {
    adult: { name: "Adult BJJ", discipline: "bjj", ageGroup: "adults" },
    kids: { name: "Kids BJJ", discipline: "bjj", ageGroup: "kids" },
  },
  classes: {
    fundamentals: { name: "Gi Fundamentals", program: "adult", capacity: 24, coach: 0 },
    allLevels: { name: "Gi All Levels", program: "adult", capacity: 30, coach: 0 },
    nogi: { name: "No-Gi", program: "adult", capacity: 24, coach: 1 },
    comp: { name: "Competition Training", program: "adult", capacity: 16, isSparring: true, coach: 1, minRank: 1 },
    openMat: { name: "Open Mat", program: "adult", capacity: 40, coach: 0 },
    kids: { name: "Kids BJJ", program: "kids", capacity: 20, coach: 2 },
  },
  timetable: [
    [1, 6, 30, "fundamentals", 60], [1, 16, 30, "kids", 45], [1, 18, 0, "allLevels", 75],
    [2, 12, 0, "nogi", 60], [2, 16, 30, "kids", 45], [2, 18, 0, "fundamentals", 60], [2, 19, 15, "comp", 75],
    [3, 6, 30, "fundamentals", 60], [3, 16, 30, "kids", 45], [3, 18, 0, "allLevels", 75],
    [4, 12, 0, "nogi", 60], [4, 16, 30, "kids", 45], [4, 18, 0, "nogi", 60], [4, 19, 15, "comp", 75],
    [5, 12, 0, "allLevels", 60], [5, 17, 30, "fundamentals", 60],
    [6, 9, 30, "kids", 45], [6, 10, 30, "openMat", 120],
  ],
  coaches: [["Marco", "Alves"], ["Tess", "Nakamura"], ["Owen", "Reilly"]],
  plans: [
    { key: "adult", name: "Unlimited Jiu-Jitsu", type: "recurring", priceCents: 18900, interval: "month" },
    { key: "kids", name: "Kids Jiu-Jitsu", type: "recurring", priceCents: 13900, interval: "month" },
    { key: "punch", name: "8-Class Pack", type: "punch_card", priceCents: 16000, credits: 8 },
    { key: "dropIn", name: "Mat Fee", type: "drop_in", priceCents: 3000 },
  ],
  ranks: {
    adult: { ranks: BELTS, presetSource: "ibjjf_adult" },
    kids: { ranks: KIDS_BELTS, presetSource: "ibjjf_kids" },
  },
  crowdOffset: 5,
  kids: true,
};

export const fitnessPreset: GymPreset = {
  key: "fitness",
  slug: "forge-sc",
  name: "Forge Strength & Conditioning",
  businessType: "fitness",
  timezone: "America/Denver",
  locationName: "Forge Downtown",
  settings: { announcement: "Testing week starts Monday: back squat, 2k row and max pull-ups.", brandColor: "#ea580c" },
  disciplines: { strength: { name: "Strength", family: "strength" }, conditioning: { name: "Conditioning", family: "conditioning" } },
  programs: {
    group: { name: "Group Training", discipline: "strength", ageGroup: "adults" },
    barbell: { name: "Barbell Club", discipline: "strength", ageGroup: "adults" },
  },
  classes: {
    strength: { name: "Strength & Conditioning", program: "group", capacity: 16, coach: 0 },
    engine: { name: "Engine (Conditioning)", program: "group", capacity: 20, coach: 1 },
    barbell: { name: "Barbell Club", program: "barbell", capacity: 10, coach: 0 },
    mobility: { name: "Mobility & Core", program: "group", capacity: 20, coach: 2 },
  },
  timetable: [
    [1, 5, 30, "strength", 60], [1, 6, 30, "strength", 60], [1, 12, 0, "engine", 45], [1, 17, 30, "strength", 60],
    [2, 5, 30, "engine", 45], [2, 12, 0, "strength", 60], [2, 17, 30, "barbell", 90], [2, 18, 30, "mobility", 45],
    [3, 5, 30, "strength", 60], [3, 6, 30, "strength", 60], [3, 12, 0, "engine", 45], [3, 17, 30, "strength", 60],
    [4, 5, 30, "engine", 45], [4, 12, 0, "strength", 60], [4, 17, 30, "barbell", 90], [4, 18, 30, "mobility", 45],
    [5, 5, 30, "strength", 60], [5, 12, 0, "engine", 45], [5, 16, 30, "strength", 60],
    [6, 8, 0, "strength", 60], [6, 9, 15, "engine", 45],
  ],
  coaches: [["Nadia", "Brennan"], ["Chris", "Oduya"], ["Lena", "Hoff"]],
  plans: [
    { key: "adult", name: "Unlimited Membership", type: "recurring", priceCents: 19900, interval: "month" },
    { key: "punch", name: "10-Session Pack", type: "punch_card", priceCents: 22000, credits: 10 },
    { key: "dropIn", name: "Drop-in", type: "drop_in", priceCents: 2500 },
  ],
  benchmarks: [
    { name: "Back Squat 1RM", unit: "lb", higherIsBetter: true, category: "Strength", start: 155, step: 10 },
    { name: "Deadlift 1RM", unit: "lb", higherIsBetter: true, category: "Strength", start: 205, step: 15 },
    { name: "Bench Press 1RM", unit: "lb", higherIsBetter: true, category: "Strength", start: 115, step: 5 },
    { name: "2k Row", unit: "seconds", higherIsBetter: false, category: "Conditioning", start: 492, step: -6 },
    { name: "Max Pull-ups", unit: "reps", higherIsBetter: true, category: "Gymnastics", start: 6, step: 2 },
  ],
  crowdOffset: 9,
  kids: false,
};

export const gymPresets = { muay_thai: muayThaiPreset, bjj: bjjPreset, fitness: fitnessPreset } as const;
export type PresetKey = keyof typeof gymPresets;

// ---------------------------------------------------------------------------
// Seeder
// ---------------------------------------------------------------------------

/** The pilot gym (3 Lions Muay Thai). Kept for existing callers. */
export function seedPilotGym(db: Db, opts: SeedOptions = {}): Promise<SeedResult> {
  return seedGym(db, muayThaiPreset, opts);
}

/**
 * Creates a gym from a preset in one transaction. Must run as the owner role
 * (tenant creation happens before any tenant context exists). Throws if the
 * slug is taken, so it never touches an existing gym.
 */
export async function seedGym(db: Db, preset: GymPreset, opts: SeedOptions = {}): Promise<SeedResult> {
  const slug = opts.slug ?? preset.slug;
  const now = opts.now ?? new Date();
  const weeks = opts.weeks ?? 3;
  const { timezone } = preset;
  const year = now.getUTCFullYear();

  return db.transaction(async (tx) => {
    const [t] = await tx
      .insert(s.tenant)
      .values({ name: opts.name ?? preset.name, slug, timezone, businessType: preset.businessType, settings: preset.settings })
      .returning();
    const tenantId = t!.id;
    for (const userId of opts.owners ?? []) await tx.insert(s.roleAssignment).values({ tenantId, userId, role: "owner" });

    const [loc] = await tx.insert(s.location).values({ tenantId, name: preset.locationName, address: "123 Example St (fake)", timezone }).returning();

    const disciplines: Record<string, string> = {};
    for (const [key, d] of Object.entries(preset.disciplines)) {
      const [row] = await tx.insert(s.discipline).values({ tenantId, ...d }).returning();
      disciplines[key] = row!.id;
    }
    const programs: Record<string, typeof s.program.$inferSelect> = {};
    for (const [key, p] of Object.entries(preset.programs)) {
      const [row] = await tx
        .insert(s.program)
        .values({ tenantId, disciplineId: disciplines[p.discipline]!, locationId: loc!.id, name: p.name, ageGroup: p.ageGroup })
        .returning();
      programs[key] = row!;
    }

    const plans: Record<string, string> = {};
    for (const p of preset.plans) {
      const [row] = await tx
        .insert(s.membershipPlan)
        .values({ tenantId, name: p.name, type: p.type, priceCents: p.priceCents, interval: p.interval, credits: p.credits })
        .returning();
      plans[p.key] = row!.id;
    }

    // Rank ladders: main levels, with stripes as child ranks.
    const tracks: Record<string, { id: string; main: string[]; stripes: Record<string, string[]> }> = {};
    for (const [progKey, def] of Object.entries(preset.ranks ?? {})) {
      const p = programs[progKey]!;
      const [track] = await tx
        .insert(s.rankTrack)
        .values({ tenantId, disciplineId: p.disciplineId, programId: p.id, name: p.name, audience: p.ageGroup === "kids" ? "kids" : "adult", presetSource: def.presetSource })
        .returning();
      const main = await tx
        .insert(s.rank)
        .values(def.ranks.map((r, i) => ({ tenantId, trackId: track!.id, order: i + 1, name: r.name, color: r.color })))
        .returning();
      const stripes: Record<string, string[]> = {};
      for (const [i, r] of def.ranks.entries()) {
        if (!r.stripes) continue;
        const rows = await tx
          .insert(s.rank)
          .values(Array.from({ length: r.stripes }, (_, k) => ({ tenantId, trackId: track!.id, parentRankId: main[i]!.id, order: k + 1, name: `${r.name} · stripe ${k + 1}`, color: r.color })))
          .returning();
        stripes[main[i]!.id] = rows.map((x) => x.id);
      }
      tracks[progKey] = { id: track!.id, main: main.map((r) => r.id), stripes };
    }

    // Coaches: people records so sessions can name them.
    const coaches = await tx
      .insert(s.person)
      .values(preset.coaches.map(([firstName, lastName]) => ({ tenantId, firstName, lastName, email: `coach.${firstName}.${lastName}@example.com`.toLowerCase(), lifecycleStage: "member" as const, homeLocationId: loc!.id })))
      .returning();

    // Class types and sessions
    const classTypes: Record<string, string> = {};
    for (const [key, c] of Object.entries(preset.classes)) {
      const p = programs[c.program]!;
      const [ct] = await tx
        .insert(s.classType)
        .values({
          tenantId,
          disciplineId: p.disciplineId,
          programId: p.id,
          name: c.name,
          capacity: c.capacity,
          isSparring: c.isSparring ?? false,
          trialAllowed: !c.isSparring,
          minRankId: c.minRank !== undefined ? tracks[c.program]?.main[c.minRank] : undefined,
        })
        .returning();
      classTypes[key] = ct!.id;
    }
    const kidsClassTypes = new Set(Object.entries(preset.classes).filter(([, c]) => preset.programs[c.program]?.ageGroup === "kids").map(([k]) => classTypes[k]!));
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
    const sessionRows: (typeof s.classSession.$inferInsert)[] = [];
    for (let w = 0; w < weeks; w++) {
      for (const [weekday, hour, minute, key, durationMin] of preset.timetable) {
        const d = new Date(monday.getTime() + (w * 7 + weekday - 1) * 86_400_000);
        const startsAt = zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, minute, timezone);
        const c = preset.classes[key]!;
        sessionRows.push({
          id: uuidv7(),
          tenantId,
          classTypeId: classTypes[key]!,
          locationId: loc!.id,
          startsAt,
          durationMin,
          status: startsAt.getTime() + durationMin * 60_000 < now.getTime() ? "completed" : "scheduled",
          coachPersonId: coaches[c.coach % coaches.length]!.id,
        });
      }
    }
    await tx.insert(s.classSession).values(sessionRows);

    // People: Maya Torres first in every gym (the demo member), then a rotating crowd.
    const crowd = [ADULTS[0], ...Array.from({ length: CROWD - 1 }, (_, i) => ADULTS[1 + ((i + preset.crowdOffset) % (ADULTS.length - 1))]!)];
    const adults = await tx
      .insert(s.person)
      .values(
        crowd.map(([firstName, lastName], i) => ({
          tenantId,
          firstName,
          lastName,
          email: `${firstName}.${lastName}@example.com`.toLowerCase(),
          phone: `555-01${String(i).padStart(2, "0")}`,
          dob: `${year - 22 - ((i * 7) % 25)}-0${(i % 9) + 1}-15`,
          lifecycleStage: i === crowd.length - 1 ? ("former" as const) : ("member" as const),
          homeLocationId: loc!.id,
        })),
      )
      .returning();
    const kidDefs = preset.kids ? KIDS : [];
    const kids = kidDefs.length
      ? await tx
          .insert(s.person)
          .values(kidDefs.map(([parent, firstName, born]) => ({ tenantId, firstName, lastName: adults[parent]!.lastName, dob: `${born}-06-01`, lifecycleStage: "member" as const, homeLocationId: loc!.id })))
          .returning()
      : [];
    const leads = await tx
      .insert(s.person)
      .values(LEADS.map(([firstName, lastName, stage]) => ({ tenantId, firstName, lastName, email: `${firstName}.${lastName}@example.com`.toLowerCase(), lifecycleStage: stage, homeLocationId: loc!.id })))
      .returning();
    await tx.insert(s.personStageEvent).values([
      ...adults.map((p) => ({ tenantId, personId: p.id, fromStage: "lead" as const, toStage: "member" as const, source: "seed" })),
      ...leads.map((p) => ({ tenantId, personId: p.id, fromStage: null, toStage: p.lifecycleStage, source: "website" })),
    ]);

    // Households for families with kids
    for (const pi of [...new Set(kidDefs.map(([p]) => p))]) {
      const parent = adults[pi]!;
      const [hh] = await tx.insert(s.household).values({ tenantId, name: `${parent.lastName} family`, billingOwnerPersonId: parent.id }).returning();
      const myKids = kids.filter((_, k) => kidDefs[k]![0] === pi);
      await tx.insert(s.householdMember).values([
        { tenantId, householdId: hh!.id, personId: parent.id, relation: "self" },
        ...myKids.map((k) => ({ tenantId, householdId: hh!.id, personId: k.id, relation: "child" as const })),
      ]);
      await tx.insert(s.membership).values(myKids.map((k) => ({ tenantId, personId: k.id, planId: plans.kids ?? plans.adult!, householdId: hh!.id, startDate: `${year}-01-10` })));
    }

    // Memberships: a mix of states that the dashboard should show
    const statuses = ["active", "active", "active", "active", "on_hold", "pending_cancel"] as const;
    await tx.insert(s.membership).values(
      adults.map((p, i) => ({
        tenantId,
        personId: p.id,
        planId: i % 5 === 4 && plans.punch ? plans.punch : plans.adult!,
        status: p.lifecycleStage === "former" ? ("cancelled" as const) : statuses[i % statuses.length]!,
        startDate: `${year - (i % 3)}-0${(i % 9) + 1}-01`,
        cancelEffectiveAt: p.lifecycleStage === "former" ? `${year}-01-31` : null,
      })),
    );

    // Ranks: adults on the adult ladder, kids on the kids ladder. Stripes where the ladder has them.
    const rankRows: (typeof s.memberRank.$inferInsert)[] = [];
    const rankFor = (track: (typeof tracks)[string], i: number, spread: number) => {
      const main = track.main[i % Math.min(spread, track.main.length)]!;
      const st = track.stripes[main];
      return st && i % 3 !== 0 ? st[i % st.length]! : main;
    };
    const adultTrack = tracks.adult;
    const kidsTrack = tracks.kids;
    if (adultTrack) {
      for (const [i, p] of adults.entries()) {
        rankRows.push({ tenantId, personId: p.id, trackId: adultTrack.id, currentRankId: i === 0 ? adultTrack.main[2]! : rankFor(adultTrack, i, 6), sinceDate: `${year}-0${(i % 9) + 1}-01` });
      }
    }
    if (kidsTrack) {
      for (const [i, p] of kids.entries()) rankRows.push({ tenantId, personId: p.id, trackId: kidsTrack.id, currentRankId: rankFor(kidsTrack, i, 5), sinceDate: `${year}-03-01` });
    }
    if (rankRows.length) await tx.insert(s.memberRank).values(rankRows);
    // A promotion history for the demo member.
    if (tracks.adult) {
      const m = tracks.adult.main;
      await tx.insert(s.promotionEvent).values([
        { tenantId, personId: adults[0]!.id, fromRankId: null, toRankId: m[0]!, promotedOn: `${year - 1}-08-19`, notes: "Joined" },
        { tenantId, personId: adults[0]!.id, fromRankId: m[0]!, toRankId: m[1]!, promotedOn: `${year}-03-02` },
        { tenantId, personId: adults[0]!.id, fromRankId: m[1]!, toRankId: m[2]!, promotedOn: `${year}-09-14`, promotedByPersonId: coaches[0]!.id },
      ]);
    }

    // Benchmarks with a few months of improving results per active member.
    const active = adults.filter((p) => p.lifecycleStage === "member");
    if (preset.benchmarks?.length) {
      const bms = await tx
        .insert(s.benchmark)
        .values(preset.benchmarks.map((b) => ({ tenantId, disciplineId: Object.values(disciplines)[0], name: b.name, unit: b.unit, higherIsBetter: b.higherIsBetter, category: b.category })))
        .returning();
      const results: (typeof s.benchmarkResult.$inferInsert)[] = [];
      active.forEach((p, pi) => {
        bms.forEach((bm, bi) => {
          const def = preset.benchmarks![bi]!;
          const base = def.start + ((pi * 7 + bi * 3) % 5) * def.step;
          for (let k = 0; k < 4; k++) {
            const when = new Date(now.getTime() - (150 - k * 45 + pi) * 86_400_000);
            const wobble = k === 2 && pi % 4 === 0 ? -1 : k; // not every test is a PR
            results.push({ tenantId, benchmarkId: bm.id, personId: p.id, value: String(Math.max(1, base + wobble * def.step)), recordedAt: when });
          }
        });
      });
      await tx.insert(s.benchmarkResult).values(results);
    }

    // Bookings and attendance: past sessions attended (some no-shows), upcoming booked.
    // Older history (8 weeks) so streaks and consistency charts have something to show.
    const historyRows: (typeof s.classSession.$inferInsert)[] = [];
    const adultClassKeys = Object.keys(preset.classes).filter((k) => !kidsClassTypes.has(classTypes[k]!));
    for (let w = 1; w <= 8; w++) {
      for (const [weekday, hour, minute, key, durationMin] of preset.timetable) {
        if ((weekday + w) % 2) continue; // half the timetable is enough for history
        const d = new Date(monday.getTime() + ((-w * 7) + weekday - 1) * 86_400_000);
        const startsAt = zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, minute, timezone);
        historyRows.push({ id: uuidv7(), tenantId, classTypeId: classTypes[key]!, locationId: loc!.id, startsAt, durationMin, status: "completed", coachPersonId: coaches[preset.classes[key]!.coach % coaches.length]!.id });
      }
    }
    if (historyRows.length) await tx.insert(s.classSession).values(historyRows);

    const bookingRows: (typeof s.booking.$inferInsert)[] = [];
    const attendanceRows: (typeof s.attendance.$inferInsert)[] = [];
    [...sessionRows, ...historyRows].forEach((sess, si) => {
      const isKids = kidsClassTypes.has(sess.classTypeId);
      const pool = isKids ? kids : active;
      if (!pool.length) return;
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
    const firstAdultClass = classTypes[adultClassKeys[0]!];
    const nextAdult = sessionRows.find((x) => x.classTypeId === firstAdultClass && x.status === "scheduled");
    if (nextAdult) bookingRows.push({ tenantId, sessionId: nextAdult.id!, personId: leads[0]!.id, status: "booked", isTrial: true });
    for (let i = 0; i < bookingRows.length; i += 1000) await tx.insert(s.booking).values(bookingRows.slice(i, i + 1000)).onConflictDoNothing();
    for (let i = 0; i < attendanceRows.length; i += 1000) await tx.insert(s.attendance).values(attendanceRows.slice(i, i + 1000)).onConflictDoNothing();

    const result = { tenantId, slug, people: coaches.length + adults.length + kids.length + leads.length, sessions: sessionRows.length + historyRows.length, bookings: bookingRows.length };
    for (const userId of opts.members ?? []) await linkDemoMember(tx as unknown as Db, tenantId, userId);
    return result;
  });
}

/**
 * Link an existing login to the gym's demo member (Maya Torres) and give it the
 * member role, so that login can use the member app. Safe to run again.
 */
export async function linkDemoMember(db: Db, tenantId: string, userId: string): Promise<boolean> {
  const [maya] = await db
    .select({ id: s.person.id, userId: s.person.userId })
    .from(s.person)
    .where(and(eq(s.person.tenantId, tenantId), eq(s.person.firstName, "Maya"), eq(s.person.lastName, "Torres")))
    .limit(1);
  if (!maya) return false;
  const [already] = await db.select({ id: s.person.id }).from(s.person).where(and(eq(s.person.tenantId, tenantId), eq(s.person.userId, userId))).limit(1);
  if (!already) await db.update(s.person).set({ userId }).where(eq(s.person.id, maya.id));
  await db.insert(s.roleAssignment).values({ tenantId, userId, role: "member" }).onConflictDoNothing();
  return true;
}
