// First-run setup wizard: the questions, the answers, and what they turn into.
//
// planSetup() is pure: answers in, a plan out (business type, settings, and the
// starter rows to create). applyGymSetup (setup-apply.ts) writes the plan.
// Keeping the mapping pure means the wizard can preview it in the browser and
// tests can check it without a database.

import { businessTypes, type BusinessType, type DisciplineFamily, type Features, type GymSettings, type InventorySettings, type Terms } from "./business-types.ts";
import { mergeGymSettings, parseGymSettings } from "./settings.ts";

export type RankDef = { name: string; color: string; stripes?: number };

// ---------- rank systems ----------

export const RANK_SYSTEM_KEYS = ["none", "armbands", "bjj_belts", "karate_belts", "levels"] as const;
export type RankSystemKey = (typeof RANK_SYSTEM_KEYS)[number];

export type RankSystem = {
  label: string;
  description: string;
  /** What the app calls one rank: "Armband", "Belt", "Level". */
  term: string;
  presetSource: string;
  adult: RankDef[];
  /** Kids ladder, used when the gym runs kids classes. Falls back to adult. */
  kids?: RankDef[];
};

const W = "#f4f4f5";
export const rankSystems: Record<Exclude<RankSystemKey, "none">, RankSystem> = {
  armbands: {
    label: "Armbands (Prajied)",
    description: "Coloured armbands, gym-defined order. Edit colours after setup.",
    term: "Armband",
    presetSource: "muay_thai_armband",
    adult: [
      { name: "White", color: W }, { name: "Yellow", color: "#facc15" }, { name: "Orange", color: "#fb923c" },
      { name: "Green", color: "#22c55e" }, { name: "Blue", color: "#3b82f6" }, { name: "Purple", color: "#a855f7" },
      { name: "Brown", color: "#92400e" }, { name: "Red", color: "#dc2626" }, { name: "Black", color: "#18181b" },
    ],
    kids: [
      { name: "White", color: W }, { name: "White/Yellow", color: "#fde68a" }, { name: "Yellow", color: "#facc15" },
      { name: "Yellow/Orange", color: "#fdba74" }, { name: "Orange", color: "#fb923c" }, { name: "Orange/Green", color: "#86efac" },
      { name: "Green", color: "#22c55e" },
    ],
  },
  bjj_belts: {
    label: "IBJJF belts + stripes",
    description: "White to black with 4 stripes per belt. Kids: grey, yellow, orange, green.",
    term: "Belt",
    presetSource: "ibjjf",
    adult: [
      { name: "White", color: W, stripes: 4 }, { name: "Blue", color: "#2563eb", stripes: 4 },
      { name: "Purple", color: "#7e22ce", stripes: 4 }, { name: "Brown", color: "#78350f", stripes: 4 }, { name: "Black", color: "#18181b" },
    ],
    kids: [
      { name: "White", color: W, stripes: 4 }, { name: "Grey", color: "#a1a1aa", stripes: 4 }, { name: "Yellow", color: "#facc15", stripes: 4 },
      { name: "Orange", color: "#fb923c", stripes: 4 }, { name: "Green", color: "#22c55e", stripes: 4 },
    ],
  },
  karate_belts: {
    label: "Coloured belts",
    description: "Karate-style belts, white to black. Common in kickboxing schools.",
    term: "Belt",
    presetSource: "coloured_belts",
    adult: [
      { name: "White", color: W }, { name: "Yellow", color: "#facc15" }, { name: "Orange", color: "#fb923c" },
      { name: "Green", color: "#22c55e" }, { name: "Blue", color: "#3b82f6" }, { name: "Purple", color: "#a855f7" },
      { name: "Brown", color: "#92400e" }, { name: "Black", color: "#18181b" },
    ],
  },
  levels: {
    label: "Levels 1 to 5",
    description: "Simple skill levels. Good for gating sparring or advanced classes.",
    term: "Level",
    presetSource: "levels",
    adult: [
      { name: "Level 1", color: "#e4e4e7" }, { name: "Level 2", color: "#a1a1aa" }, { name: "Level 3", color: "#71717a" },
      { name: "Level 4", color: "#3f3f46" }, { name: "Level 5", color: "#18181b" },
    ],
  },
};

// ---------- disciplines ----------

export const SETUP_DISCIPLINE_KEYS = ["strength", "mma", "bjj", "boxing", "kickboxing", "muay_thai"] as const;
export type SetupDisciplineKey = (typeof SETUP_DISCIPLINE_KEYS)[number];

export type SetupDiscipline = {
  label: string;
  /** Name of the discipline row. */
  name: string;
  family: DisciplineFamily;
  /** Allowed rank systems, default first. */
  rankSystems: RankSystemKey[];
  /** Contact training that usually needs a sparring waiver. */
  contact: boolean;
};

export const setupDisciplines: Record<SetupDisciplineKey, SetupDiscipline> = {
  strength: { label: "Strength & conditioning", name: "Strength & Conditioning", family: "strength", rankSystems: ["none"], contact: false },
  mma: { label: "MMA", name: "MMA", family: "mma", rankSystems: ["levels", "none"], contact: true },
  bjj: { label: "Brazilian jiu-jitsu", name: "Brazilian Jiu-Jitsu", family: "grappling", rankSystems: ["bjj_belts", "levels", "none"], contact: true },
  boxing: { label: "Boxing", name: "Boxing", family: "striking", rankSystems: ["none", "levels"], contact: true },
  kickboxing: { label: "Kickboxing", name: "Kickboxing", family: "striking", rankSystems: ["karate_belts", "levels", "none"], contact: true },
  muay_thai: { label: "Muay Thai", name: "Muay Thai", family: "striking", rankSystems: ["armbands", "levels", "none"], contact: true },
};

// ---------- plans ----------

export const SETUP_PLAN_TYPES = ["recurring", "punch_card", "drop_in", "private"] as const;
export type SetupPlanType = (typeof SETUP_PLAN_TYPES)[number];

export const setupPlanDefaults: Record<SetupPlanType, { name: string; priceCents: number; interval?: "month"; credits?: number }> = {
  recurring: { name: "Unlimited Membership", priceCents: 15900, interval: "month" },
  punch_card: { name: "10-Class Pack", priceCents: 18000, credits: 10 },
  drop_in: { name: "Drop-in", priceCents: 2500 },
  private: { name: "Private Lesson", priceCents: 8000 },
};

export const COACH_TERMS = ["Coach", "Instructor", "Trainer", "Kru", "Professor"] as const;

export const STARTER_BENCHMARKS = [
  { name: "Back Squat 1RM", unit: "lb", higherIsBetter: true, category: "Strength" },
  { name: "Deadlift 1RM", unit: "lb", higherIsBetter: true, category: "Strength" },
  { name: "Bench Press 1RM", unit: "lb", higherIsBetter: true, category: "Strength" },
  { name: "2k Row", unit: "seconds", higherIsBetter: false, category: "Conditioning" },
  { name: "Max Pull-ups", unit: "reps", higherIsBetter: true, category: "Gymnastics" },
] as const;

// ---------- answers ----------

export type SetupAnswers = {
  disciplines: SetupDisciplineKey[];
  /** Rank system per picked discipline. Missing means the discipline's default. */
  ranks: Partial<Record<SetupDisciplineKey, RankSystemKey>>;
  /** Track PRs and benchmark tests (S&C). */
  benchmarks: boolean;
  kids: boolean;
  sparring: boolean;
  coachTerm: string;
  inventory: InventorySettings;
  plans: { type: SetupPlanType; priceCents: number }[];
};

export const defaultAnswers = (): SetupAnswers => ({
  disciplines: [],
  ranks: {},
  benchmarks: true,
  kids: true,
  sparring: true,
  coachTerm: "Coach",
  inventory: { mode: "desk", categories: ["gear", "apparel"], trackStock: true, lowStockAlerts: true },
  plans: [
    { type: "recurring", priceCents: setupPlanDefaults.recurring.priceCents },
    { type: "drop_in", priceCents: setupPlanDefaults.drop_in.priceCents },
  ],
});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const inList = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

export const MAX_PRICE_CENTS = 10_000_00;

/** Validates untrusted wizard input. Returns an error code instead of throwing. */
export function parseSetupAnswers(input: unknown): { ok: true; answers: SetupAnswers } | { ok: false; error: string } {
  if (!isObj(input)) return { ok: false, error: "invalid" };
  const disciplines = Array.isArray(input.disciplines) ? [...new Set(input.disciplines.filter((d) => inList(d, SETUP_DISCIPLINE_KEYS)))] : [];
  if (!disciplines.length) return { ok: false, error: "pick_discipline" };
  const ranks: SetupAnswers["ranks"] = {};
  const rawRanks = isObj(input.ranks) ? input.ranks : {};
  for (const d of disciplines) {
    const v = rawRanks[d];
    ranks[d] = inList(v, setupDisciplines[d].rankSystems) ? v : setupDisciplines[d].rankSystems[0]!;
  }
  const plans: SetupAnswers["plans"] = [];
  for (const p of Array.isArray(input.plans) ? input.plans : []) {
    if (!isObj(p) || !inList(p.type, SETUP_PLAN_TYPES) || plans.some((x) => x.type === p.type)) continue;
    const price = p.priceCents;
    if (typeof price !== "number" || !Number.isInteger(price) || price < 0 || price > MAX_PRICE_CENTS) return { ok: false, error: "bad_price" };
    plans.push({ type: p.type, priceCents: price });
  }
  const coachTerm = inList(input.coachTerm, COACH_TERMS) ? input.coachTerm : "Coach";
  const inventory = parseGymSettings({ inventory: input.inventory }).inventory ?? { mode: "none", categories: [], trackStock: false, lowStockAlerts: false };
  return {
    ok: true,
    answers: {
      disciplines,
      ranks,
      benchmarks: input.benchmarks === true,
      kids: input.kids === true,
      sparring: input.sparring === true,
      coachTerm,
      inventory,
      plans,
    },
  };
}

// ---------- plan ----------

export type SetupPlan = {
  businessType: BusinessType;
  /** Merged on top of the gym's current settings. null clears an override. */
  settingsPatch: Record<string, unknown>;
  /** The patch applied to empty settings: what a brand-new gym ends up with. */
  settings: GymSettings;
  disciplines: { key: SetupDisciplineKey; name: string; family: DisciplineFamily }[];
  programs: { key: string; discipline: SetupDisciplineKey; name: string; ageGroup: "adults" | "kids" }[];
  rankTracks: { program: string; name: string; audience: "adult" | "kids"; presetSource: string; ranks: RankDef[] }[];
  benchmarks: { discipline: SetupDisciplineKey; name: string; unit: string; higherIsBetter: boolean; category: string }[];
  plans: { name: string; type: SetupPlanType; priceCents: number; interval?: "month"; credits?: number }[];
};

const plural = (w: string) => (/(ch|sh|s|x)$/i.test(w) ? `${w}es` : `${w}s`);

export function planSetup(a: SetupAnswers, now = new Date()): SetupPlan {
  const martial = a.disciplines.filter((d) => d !== "strength");
  const hasStrength = a.disciplines.includes("strength");
  const businessType: BusinessType = martial.length ? "martial_arts" : "fitness";

  const disciplines = a.disciplines.map((key) => ({ key, name: setupDisciplines[key].name, family: setupDisciplines[key].family }));
  const programs: SetupPlan["programs"] = [];
  const rankTracks: SetupPlan["rankTracks"] = [];
  const termsUsed = new Set<string>();

  for (const key of a.disciplines) {
    const d = setupDisciplines[key];
    const adultName = key === "strength" ? "Group Training" : `Adult ${d.name}`;
    programs.push({ key: `${key}:adults`, discipline: key, name: adultName, ageGroup: "adults" });
    const kids = a.kids && key !== "strength";
    if (kids) programs.push({ key: `${key}:kids`, discipline: key, name: `Kids ${d.name}`, ageGroup: "kids" });

    const sysKey = a.ranks[key] ?? d.rankSystems[0]!;
    if (sysKey === "none") continue;
    const sys = rankSystems[sysKey];
    termsUsed.add(sys.term);
    rankTracks.push({ program: `${key}:adults`, name: adultName, audience: "adult", presetSource: sys.presetSource, ranks: sys.adult });
    if (kids) rankTracks.push({ program: `${key}:kids`, name: `Kids ${d.name}`, audience: "kids", presetSource: sys.presetSource, ranks: sys.kids ?? sys.adult });
  }

  const benchmarks = hasStrength && a.benchmarks ? STARTER_BENCHMARKS.map((b) => ({ discipline: "strength" as const, ...b })) : [];
  const anyContact = a.disciplines.some((d) => setupDisciplines[d].contact);

  const features: Features = {
    classes: true,
    ranks: rankTracks.length > 0,
    benchmarks: benchmarks.length > 0,
    kids: a.kids && martial.length > 0,
    sparring: a.sparring && anyContact,
    resourceBooking: false,
    proShop: a.inventory.mode !== "none",
  };
  const terms: Partial<Terms> = { coach: a.coachTerm, coaches: plural(a.coachTerm) };
  // One shared word if every ladder uses the same one, else the neutral "Rank".
  terms.rank = termsUsed.size === 1 ? [...termsUsed][0]! : "Rank";
  if (!features.ranks && features.benchmarks) terms.progress = "PRs";

  const plans = a.plans.map((p) => ({ ...setupPlanDefaults[p.type], type: p.type, priceCents: p.priceCents }));

  // Store only real overrides: anything equal to the business-type default is
  // cleared (null), so later changes to defaults still reach this gym.
  const def = businessTypes[businessType];
  const featurePatch: Record<string, boolean | null> = {};
  for (const k of Object.keys(features) as (keyof Features)[]) featurePatch[k] = features[k] === def.features[k] ? null : features[k];
  const termPatch: Record<string, string | null> = {};
  for (const k of Object.keys(def.terms) as (keyof Terms)[]) {
    const v = terms[k];
    termPatch[k] = !v || v.toLowerCase() === def.terms[k].toLowerCase() ? null : v;
  }

  const settingsPatch = {
    features: featurePatch,
    terms: termPatch,
    inventory: a.inventory,
    setup: { completedAt: now.toISOString(), disciplines: a.disciplines },
  };
  const settings = mergeGymSettings({}, settingsPatch);

  return { businessType, settingsPatch, settings, disciplines, programs, rankTracks, benchmarks, plans };
}
