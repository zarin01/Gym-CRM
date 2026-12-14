// Reading and writing a gym's settings, and applying the setup wizard.
// Callers pass a transaction from withContext / asGym, so RLS applies: only an
// owner can update the tenant row, only managers can add config rows, and the
// audit-log trigger records every change.

import { and, eq, sql } from "drizzle-orm";
import { gymConfig, isBusinessType, type BusinessType, type GymConfig, type GymSettings } from "./business-types.ts";
import type { Tx } from "./client.ts";
import * as s from "./schema/index.ts";
import { LIMITS, isTimeZone, mergeGymSettings, parseGymSettings } from "./settings.ts";
import type { SetupPlan } from "./setup.ts";
import { GymError } from "./tenant.ts";

export type GymSettingsView = {
  name: string;
  slug: string;
  timezone: string;
  businessType: BusinessType;
  /** Only what the gym has overridden. */
  settings: GymSettings;
  /** Defaults with overrides applied: what the app actually uses. */
  config: GymConfig;
};

export async function getGymSettings(tx: Tx, tenantId: string): Promise<GymSettingsView> {
  const [row] = await tx
    .select({ name: s.tenant.name, slug: s.tenant.slug, timezone: s.tenant.timezone, businessType: s.tenant.businessType, settings: s.tenant.settings })
    .from(s.tenant)
    .where(eq(s.tenant.id, tenantId));
  if (!row) throw new GymError("not_found");
  const settings = parseGymSettings(row.settings);
  return { ...row, settings, config: gymConfig(row.businessType, settings) };
}

/**
 * Merges a patch into the gym's settings. The row is locked first so two owners
 * saving different sections at once don't overwrite each other.
 */
export async function updateGymSettings(tx: Tx, tenantId: string, patch: unknown, businessType?: BusinessType): Promise<GymSettings> {
  // FOR UPDATE only sees rows the caller may update (owner), so no row = not allowed.
  const rows = await tx.execute<{ settings: unknown }>(sql`select settings from tenant where id = ${tenantId} for update`);
  if (!rows[0]) throw new GymError("forbidden");
  const next = mergeGymSettings(rows[0].settings, patch);
  const set: Partial<typeof s.tenant.$inferInsert> = { settings: next, updatedAt: new Date() };
  if (businessType !== undefined) {
    if (!isBusinessType(businessType)) throw new GymError("invalid_business_type");
    set.businessType = businessType;
  }
  const updated = await tx.update(s.tenant).set(set).where(eq(s.tenant.id, tenantId)).returning({ id: s.tenant.id });
  // RLS hides the row from non-owners instead of erroring; treat that as forbidden.
  if (!updated.length) throw new GymError("forbidden");
  return next;
}

export async function updateGymProfile(tx: Tx, tenantId: string, input: { name: unknown; timezone: unknown }): Promise<void> {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > LIMITS.gymName) throw new GymError("invalid_name");
  if (!isTimeZone(input.timezone)) throw new GymError("invalid_timezone");
  const updated = await tx.update(s.tenant).set({ name, timezone: input.timezone, updatedAt: new Date() }).where(eq(s.tenant.id, tenantId)).returning({ id: s.tenant.id });
  if (!updated.length) throw new GymError("forbidden");
}

export type SetupResult = { disciplines: number; programs: number; rankTracks: number; benchmarks: number; plans: number };

/**
 * Writes a setup plan. Additive and safe to re-run: rows whose name already
 * exists (case-insensitive) are kept, never duplicated or overwritten, so
 * running setup again only adds what's new.
 */
export async function applyGymSetup(tx: Tx, tenantId: string, plan: SetupPlan): Promise<SetupResult> {
  const result: SetupResult = { disciplines: 0, programs: 0, rankTracks: 0, benchmarks: 0, plans: 0 };
  const key = (n: string) => n.trim().toLowerCase();

  await updateGymSettings(tx, tenantId, plan.settingsPatch, plan.businessType);

  // Disciplines
  const existingD = await tx.select({ id: s.discipline.id, name: s.discipline.name }).from(s.discipline).where(eq(s.discipline.tenantId, tenantId));
  const disciplineIds = new Map<string, string>();
  for (const d of plan.disciplines) {
    let id = existingD.find((e) => key(e.name) === key(d.name))?.id;
    if (!id) {
      [{ id }] = (await tx.insert(s.discipline).values({ tenantId, name: d.name, family: d.family }).returning({ id: s.discipline.id })) as [{ id: string }];
      result.disciplines++;
    }
    disciplineIds.set(d.key, id);
  }

  // Programs
  const existingP = await tx.select({ id: s.program.id, name: s.program.name }).from(s.program).where(eq(s.program.tenantId, tenantId));
  const programIds = new Map<string, { id: string; disciplineId: string; isNew: boolean }>();
  for (const p of plan.programs) {
    const disciplineId = disciplineIds.get(p.discipline)!;
    const found = existingP.find((e) => key(e.name) === key(p.name));
    if (found) {
      programIds.set(p.key, { id: found.id, disciplineId, isNew: false });
      continue;
    }
    const [row] = await tx.insert(s.program).values({ tenantId, disciplineId, name: p.name, ageGroup: p.ageGroup }).returning({ id: s.program.id });
    programIds.set(p.key, { id: row!.id, disciplineId, isNew: true });
    result.programs++;
  }

  // Rank tracks: skip a program that already has one.
  for (const t of plan.rankTracks) {
    const prog = programIds.get(t.program)!;
    const has = await tx.select({ id: s.rankTrack.id }).from(s.rankTrack).where(and(eq(s.rankTrack.tenantId, tenantId), eq(s.rankTrack.programId, prog.id))).limit(1);
    if (has.length) continue;
    const [track] = await tx
      .insert(s.rankTrack)
      .values({ tenantId, disciplineId: prog.disciplineId, programId: prog.id, name: t.name, audience: t.audience, presetSource: t.presetSource })
      .returning({ id: s.rankTrack.id });
    const main = await tx
      .insert(s.rank)
      .values(t.ranks.map((r, i) => ({ tenantId, trackId: track!.id, order: i + 1, name: r.name, color: r.color })))
      .returning({ id: s.rank.id });
    const stripes = t.ranks.flatMap((r, i) =>
      Array.from({ length: r.stripes ?? 0 }, (_, k) => ({ tenantId, trackId: track!.id, parentRankId: main[i]!.id, order: k + 1, name: `${r.name} · stripe ${k + 1}`, color: r.color })),
    );
    if (stripes.length) await tx.insert(s.rank).values(stripes);
    result.rankTracks++;
  }

  // Benchmarks
  if (plan.benchmarks.length) {
    const existingB = await tx.select({ name: s.benchmark.name }).from(s.benchmark).where(eq(s.benchmark.tenantId, tenantId));
    const fresh = plan.benchmarks.filter((b) => !existingB.some((e) => key(e.name) === key(b.name)));
    if (fresh.length) {
      await tx.insert(s.benchmark).values(
        fresh.map((b) => ({
          tenantId,
          disciplineId: disciplineIds.get(b.discipline) ?? null,
          name: b.name,
          unit: b.unit as (typeof s.benchmarkUnit.enumValues)[number],
          higherIsBetter: b.higherIsBetter,
          category: b.category,
        })),
      );
      result.benchmarks = fresh.length;
    }
  }

  // Membership plans
  if (plan.plans.length) {
    const existingM = await tx.select({ name: s.membershipPlan.name }).from(s.membershipPlan).where(eq(s.membershipPlan.tenantId, tenantId));
    const fresh = plan.plans.filter((p) => !existingM.some((e) => key(e.name) === key(p.name)));
    if (fresh.length) {
      await tx.insert(s.membershipPlan).values(fresh.map((p) => ({ tenantId, name: p.name, type: p.type, priceCents: p.priceCents, interval: p.interval ?? null, credits: p.credits ?? null })));
      result.plans = fresh.length;
    }
  }

  return result;
}

/** Rank ladders for the settings page: track, main ranks in order, stripe count. */
export async function listRankTracks(tx: Tx, tenantId: string) {
  const tracks = await tx.select({ id: s.rankTrack.id, name: s.rankTrack.name, audience: s.rankTrack.audience, presetSource: s.rankTrack.presetSource }).from(s.rankTrack).where(eq(s.rankTrack.tenantId, tenantId)).orderBy(s.rankTrack.name);
  const ranks = await tx.select({ trackId: s.rank.trackId, parentRankId: s.rank.parentRankId, order: s.rank.order, name: s.rank.name, color: s.rank.color }).from(s.rank).where(eq(s.rank.tenantId, tenantId)).orderBy(s.rank.order);
  return tracks.map((t) => {
    const mine = ranks.filter((r) => r.trackId === t.id);
    return { ...t, ranks: mine.filter((r) => !r.parentRankId).map((r) => ({ name: r.name, color: r.color })), stripes: mine.filter((r) => r.parentRankId).length };
  });
}

export async function listPlans(tx: Tx, tenantId: string) {
  return tx.select({ id: s.membershipPlan.id, name: s.membershipPlan.name, type: s.membershipPlan.type, priceCents: s.membershipPlan.priceCents, interval: s.membershipPlan.interval, credits: s.membershipPlan.credits }).from(s.membershipPlan).where(eq(s.membershipPlan.tenantId, tenantId)).orderBy(s.membershipPlan.name);
}

export async function listDisciplines(tx: Tx, tenantId: string) {
  return tx.select({ name: s.discipline.name, family: s.discipline.family }).from(s.discipline).where(eq(s.discipline.tenantId, tenantId)).orderBy(s.discipline.name);
}
