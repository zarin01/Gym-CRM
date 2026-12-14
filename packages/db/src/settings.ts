// Gym settings: one typed contract, validated on every write.
//
// How settings work:
//  - Defaults live in code (business-types.ts), per business type.
//  - Each gym's overrides live in Postgres, in tenant.settings (jsonb).
//  - Every write goes through parseGymSettings, which keeps only known keys with
//    valid values. Unknown keys, wrong types and oversized strings are dropped,
//    so nothing a browser sends can reach the database unchecked.
//  - Only owners can write (permissions.ts "gym.settings" and the tenant RLS
//    policy), and the audit-log trigger records every change with old and new.
//  - Secrets (Stripe keys, API tokens) never go here: settings are readable by
//    everyone in the gym. They get their own encrypted columns.
//
// Pure, no imports beyond types, so client components can use it to validate too.

import {
  INVENTORY_CATEGORIES,
  INVENTORY_MODES,
  type Features,
  type GymSettings,
  type InventorySettings,
  type SetupRecord,
  type Terms,
} from "./business-types.ts";

export const FEATURE_KEYS = ["classes", "ranks", "benchmarks", "kids", "sparring", "resourceBooking", "proShop"] as const satisfies readonly (keyof Features)[];
export const TERM_KEYS = ["session", "sessions", "member", "members", "coach", "coaches", "progress", "rank"] as const satisfies readonly (keyof Terms)[];

export const LIMITS = { term: 40, announcement: 500, gymName: 80, setupDisciplines: 20 } as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);

function parseInventory(v: unknown): InventorySettings | undefined {
  if (!isObj(v)) return undefined;
  const mode = oneOf(v.mode, INVENTORY_MODES);
  if (!mode) return undefined;
  const categories = Array.isArray(v.categories) ? [...new Set(v.categories.filter((c) => oneOf(c, INVENTORY_CATEGORIES)))] : [];
  return {
    mode,
    categories: mode === "none" ? [] : (categories as InventorySettings["categories"]),
    trackStock: mode !== "none" && v.trackStock === true,
    lowStockAlerts: mode !== "none" && v.trackStock === true && v.lowStockAlerts === true,
  };
}

function parseSetup(v: unknown): SetupRecord | undefined {
  if (!isObj(v) || typeof v.completedAt !== "string" || Number.isNaN(Date.parse(v.completedAt))) return undefined;
  const disciplines = Array.isArray(v.disciplines) ? v.disciplines.filter((d): d is string => typeof d === "string" && /^[a-z_]{1,40}$/.test(d)).slice(0, LIMITS.setupDisciplines) : [];
  return { completedAt: new Date(v.completedAt).toISOString(), disciplines };
}

/** Keeps only known keys with valid values. Safe to call on anything. */
export function parseGymSettings(input: unknown): GymSettings {
  if (!isObj(input)) return {};
  const out: GymSettings = {};
  if (isObj(input.features)) {
    const f: Partial<Features> = {};
    for (const k of FEATURE_KEYS) if (typeof input.features[k] === "boolean") f[k] = input.features[k] as boolean;
    if (Object.keys(f).length) out.features = f;
  }
  if (isObj(input.terms)) {
    const t: Partial<Terms> = {};
    for (const k of TERM_KEYS) {
      const v = str(input.terms[k], LIMITS.term);
      if (v) t[k] = v;
    }
    if (Object.keys(t).length) out.terms = t;
  }
  const announcement = str(input.announcement, LIMITS.announcement);
  if (announcement) out.announcement = announcement;
  if (typeof input.brandColor === "string" && /^#[0-9a-f]{6}$/i.test(input.brandColor)) out.brandColor = input.brandColor.toLowerCase();
  const inventory = parseInventory(input.inventory);
  if (inventory) out.inventory = inventory;
  const setup = parseSetup(input.setup);
  if (setup) out.setup = setup;
  return out;
}

/**
 * Applies a patch on top of current settings, then validates the result.
 * Objects merge one level deep (features, terms); everything else replaces.
 * A null value removes the key, which puts the business-type default back.
 */
export function mergeGymSettings(current: unknown, patch: unknown): GymSettings {
  const base: Record<string, unknown> = isObj(current) ? { ...current } : {};
  if (isObj(patch)) {
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete base[k];
      else if ((k === "features" || k === "terms") && isObj(v)) {
        const merged: Record<string, unknown> = { ...(isObj(base[k]) ? (base[k] as Record<string, unknown>) : {}) };
        for (const [kk, vv] of Object.entries(v)) {
          if (vv === null) delete merged[kk];
          else merged[kk] = vv;
        }
        base[k] = merged;
      } else base[k] = v;
    }
  }
  return parseGymSettings(base);
}

export const isSetupComplete = (settings: GymSettings | null | undefined) => Boolean(settings?.setup?.completedAt);

/** IANA time zone check without a hard-coded list. */
export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
