// What kind of business a gym is, and what that means for the product.
//
// Everything that differs between a Muay Thai gym, a BJJ academy, an S&C box or
// a golf course lives here as data: wording, which features are on, how members
// see their progress, and starter disciplines. Screens read the resolved config
// (gymConfig) instead of checking the business type, so adding a new kind of
// business is a new entry here plus seed data, not a fork of the UI.
//
// Pure data with no imports, so client components can use it too.

export const BUSINESS_TYPES = ["martial_arts", "fitness", "golf", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/**
 * How members see progress.
 *  ranks:      belts, armbands, stripes (rank_track / rank)
 *  benchmarks: personal records and tests (benchmark / benchmark_result)
 *  attendance: streaks and class counts only
 */
export type ProgressKind = "ranks" | "benchmarks" | "attendance";

export type Features = {
  /** Group classes with a schedule and capacity. */
  classes: boolean;
  /** Belt / armband ladders and promotions. */
  ranks: boolean;
  /** PRs, benchmark workouts, test results. */
  benchmarks: boolean;
  /** Kids programs, parents booking for children. */
  kids: boolean;
  /** Sparring / contact classes that need an extra waiver. */
  sparring: boolean;
  /**
   * Booking a resource for a time slot (tee times, bays, courts, private rooms).
   * Planned, not built yet: the data model leaves room for it (see docs/verticals.md).
   */
  resourceBooking: boolean;
  /** Retail sales at the desk. */
  proShop: boolean;
};

export type Terms = {
  /** One scheduled thing a member books: "class", "session", "tee time". */
  session: string;
  sessions: string;
  /** What the gym calls its people. */
  member: string;
  members: string;
  coach: string;
  coaches: string;
  /** Name of the progress tab. */
  progress: string;
  /** "Belt", "Armband", "Level". Only used when ranks are on. */
  rank: string;
};

export type BusinessTypeDef = {
  label: string;
  progress: ProgressKind;
  features: Features;
  terms: Terms;
  /** Starter disciplines for a new gym of this type. */
  disciplines: { name: string; family: DisciplineFamily }[];
};

export const DISCIPLINE_FAMILIES = ["striking", "grappling", "mma", "movement", "strength", "conditioning", "mind_body", "golf", "other"] as const;
export type DisciplineFamily = (typeof DISCIPLINE_FAMILIES)[number];

const baseTerms: Terms = {
  session: "class",
  sessions: "classes",
  member: "member",
  members: "members",
  coach: "coach",
  coaches: "coaches",
  progress: "Progress",
  rank: "Rank",
};

export const businessTypes: Record<BusinessType, BusinessTypeDef> = {
  martial_arts: {
    label: "Martial arts",
    progress: "ranks",
    features: { classes: true, ranks: true, benchmarks: false, kids: true, sparring: true, resourceBooking: false, proShop: true },
    terms: { ...baseTerms, rank: "Belt" },
    disciplines: [{ name: "Muay Thai", family: "striking" }],
  },
  fitness: {
    label: "Strength & conditioning",
    progress: "benchmarks",
    features: { classes: true, ranks: false, benchmarks: true, kids: false, sparring: false, resourceBooking: false, proShop: true },
    terms: { ...baseTerms, progress: "PRs" },
    disciplines: [
      { name: "Strength", family: "strength" },
      { name: "Conditioning", family: "conditioning" },
    ],
  },
  golf: {
    label: "Golf",
    progress: "attendance",
    // Clinics and lessons are classes; tee times arrive with resourceBooking.
    features: { classes: true, ranks: false, benchmarks: false, kids: true, sparring: false, resourceBooking: true, proShop: true },
    terms: { ...baseTerms, session: "tee time", sessions: "tee times", coach: "pro", coaches: "pros", progress: "My game" },
    disciplines: [{ name: "Golf", family: "golf" }],
  },
  other: {
    label: "Other",
    progress: "attendance",
    features: { classes: true, ranks: false, benchmarks: false, kids: false, sparring: false, resourceBooking: false, proShop: false },
    terms: baseTerms,
    disciplines: [],
  },
};

export const INVENTORY_MODES = ["none", "desk", "shop"] as const;
export type InventoryMode = (typeof INVENTORY_MODES)[number];
export const INVENTORY_CATEGORIES = ["gear", "apparel", "nutrition", "rentals", "equipment"] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export type InventorySettings = {
  /** none: no retail. desk: a few items rung up at the desk. shop: a full pro shop. */
  mode: InventoryMode;
  categories: InventoryCategory[];
  /** Count stock on hand and take it down on each sale. */
  trackStock: boolean;
  /** Flag items at or under their reorder point. */
  lowStockAlerts: boolean;
};

/** Written by the setup wizard. Its presence means first-run setup is done. */
export type SetupRecord = {
  completedAt: string;
  /** Setup-wizard discipline keys the owner picked (see setup.ts). */
  disciplines: string[];
};

/**
 * Per-gym overrides stored in tenant.settings. Everything optional.
 * Every write goes through parseGymSettings (settings.ts), which drops anything
 * not described here, so this type is the whole contract.
 */
export type GymSettings = {
  features?: Partial<Features>;
  terms?: Partial<Terms>;
  /** Pinned message on the member Today screen. */
  announcement?: string;
  /** Brand colour for the member app (hex). */
  brandColor?: string;
  inventory?: InventorySettings;
  setup?: SetupRecord;
};

export type GymConfig = {
  businessType: BusinessType;
  label: string;
  progress: ProgressKind;
  features: Features;
  terms: Terms;
  announcement: string | null;
  brandColor: string | null;
};

export function isBusinessType(v: unknown): v is BusinessType {
  return typeof v === "string" && (BUSINESS_TYPES as readonly string[]).includes(v);
}

/** Business-type defaults with the gym's own overrides on top. Unknown keys are ignored. */
export function gymConfig(type: string, settings: GymSettings | null | undefined): GymConfig {
  const businessType = isBusinessType(type) ? type : "other";
  const def = businessTypes[businessType];
  const s = settings ?? {};
  const features = { ...def.features };
  for (const k of Object.keys(features) as (keyof Features)[]) {
    const v = s.features?.[k];
    if (typeof v === "boolean") features[k] = v;
  }
  const terms = { ...def.terms };
  for (const k of Object.keys(terms) as (keyof Terms)[]) {
    const v = s.terms?.[k];
    if (typeof v === "string" && v.trim()) terms[k] = v.trim().slice(0, 40);
  }
  // Progress follows the features a gym actually has on.
  const progress: ProgressKind = features.ranks ? "ranks" : features.benchmarks ? "benchmarks" : "attendance";
  const brandColor = typeof s.brandColor === "string" && /^#[0-9a-f]{6}$/i.test(s.brandColor) ? s.brandColor : null;
  return {
    businessType,
    label: def.label,
    progress,
    features,
    terms,
    announcement: typeof s.announcement === "string" ? s.announcement.slice(0, 500) : null,
    brandColor,
  };
}
