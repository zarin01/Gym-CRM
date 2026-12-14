// Setup wizard and gym settings.
//   Pure parts always run. DB parts need:
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { gymConfig } from "../src/business-types.ts";
import { withContext, type Db } from "../src/client.ts";
import { applyGymSetup, getGymSettings, listRankTracks, updateGymProfile, updateGymSettings } from "../src/gym-settings.ts";
import * as s from "../src/schema/index.ts";
import { isSetupComplete, mergeGymSettings, parseGymSettings } from "../src/settings.ts";
import { defaultAnswers, parseSetupAnswers, planSetup, type SetupAnswers } from "../src/setup.ts";
import { createGym, GymError } from "../src/tenant.ts";
import { uuidv7 } from "../src/uuid.ts";

const answers = (over: Partial<SetupAnswers>): SetupAnswers => ({ ...defaultAnswers(), ...over });

describe("settings validation", () => {
  test("drops unknown keys, wrong types and oversized values", () => {
    const out = parseGymSettings({
      features: { ranks: true, kids: "yes", hacked: true },
      terms: { coach: "  Kru ", rank: "", nope: "x" },
      brandColor: "red; background:url(x)",
      announcement: "a".repeat(900),
      inventory: { mode: "shop", categories: ["gear", "drugs"], trackStock: true, lowStockAlerts: true },
      setup: { completedAt: "not a date" },
      __proto__: { polluted: true },
      stripeSecret: "sk_live_x",
    });
    assert.deepEqual(out.features, { ranks: true });
    assert.deepEqual(out.terms, { coach: "Kru" });
    assert.equal(out.brandColor, undefined);
    assert.equal(out.announcement!.length, 500);
    assert.deepEqual(out.inventory, { mode: "shop", categories: ["gear"], trackStock: true, lowStockAlerts: true });
    assert.equal(out.setup, undefined);
    assert.equal("stripeSecret" in out, false);
    assert.equal(parseGymSettings("nope").features, undefined);
  });

  test("merge: one level deep for features/terms, null resets to default", () => {
    const cur = { features: { ranks: true, kids: false }, terms: { coach: "Kru" }, announcement: "Hi" };
    const next = mergeGymSettings(cur, { features: { kids: true }, terms: { coach: null }, announcement: null });
    assert.deepEqual(next.features, { ranks: true, kids: true });
    assert.equal(next.terms, undefined);
    assert.equal(next.announcement, undefined);
  });

  test("inventory off clears the rest", () => {
    assert.deepEqual(parseGymSettings({ inventory: { mode: "none", categories: ["gear"], trackStock: true } }).inventory, { mode: "none", categories: [], trackStock: false, lowStockAlerts: false });
  });
});

describe("setup wizard plan", () => {
  test("answers are validated", () => {
    assert.deepEqual(parseSetupAnswers({ disciplines: [] }), { ok: false, error: "pick_discipline" });
    assert.deepEqual(parseSetupAnswers({ disciplines: ["boxing"], plans: [{ type: "recurring", priceCents: -5 }] }), { ok: false, error: "bad_price" });
    const r = parseSetupAnswers({ disciplines: ["muay_thai", "golf", "muay_thai"], ranks: { muay_thai: "bjj_belts" }, coachTerm: "<script>" });
    assert.ok(r.ok);
    assert.deepEqual(r.answers.disciplines, ["muay_thai"]);
    assert.equal(r.answers.ranks.muay_thai, "armbands", "rank system not allowed for the art falls back to default");
    assert.equal(r.answers.coachTerm, "Coach");
  });

  test("Muay Thai only: martial arts, armbands, kids ladders", () => {
    const p = planSetup(answers({ disciplines: ["muay_thai"], coachTerm: "Kru" }));
    assert.equal(p.businessType, "martial_arts");
    assert.deepEqual(p.programs.map((x) => x.name), ["Adult Muay Thai", "Kids Muay Thai"]);
    assert.deepEqual(p.rankTracks.map((t) => [t.name, t.audience]), [["Adult Muay Thai", "adult"], ["Kids Muay Thai", "kids"]]);
    const cfg = gymConfig(p.businessType, p.settings);
    assert.equal(cfg.terms.rank, "Armband");
    assert.equal(cfg.terms.coaches, "Krus");
    assert.equal(cfg.progress, "ranks");
    assert.equal(cfg.features.proShop, true);
    assert.equal(p.settings.features, undefined, "defaults are not stored as overrides");
    assert.deepEqual(p.settings.terms, { coach: "Kru", coaches: "Krus", rank: "Armband" });
  });

  test("S&C only: fitness, benchmarks, no kids programs", () => {
    const p = planSetup(answers({ disciplines: ["strength"], kids: true, inventory: { mode: "none", categories: [], trackStock: false, lowStockAlerts: false } }));
    assert.equal(p.businessType, "fitness");
    assert.equal(p.rankTracks.length, 0);
    assert.equal(p.benchmarks.length, 5);
    const cfg = gymConfig(p.businessType, p.settings);
    assert.equal(cfg.progress, "benchmarks");
    assert.equal(cfg.features.kids, false);
    assert.equal(cfg.features.sparring, false);
    assert.equal(cfg.features.proShop, false);
    assert.equal(cfg.terms.progress, "PRs");
  });

  test("large mixed gym: one ladder per art, neutral rank word", () => {
    const p = planSetup(answers({ disciplines: ["bjj", "muay_thai", "boxing", "strength"], kids: false }));
    assert.equal(p.businessType, "martial_arts");
    assert.deepEqual(p.rankTracks.map((t) => t.presetSource), ["ibjjf", "muay_thai_armband"]);
    const cfg = gymConfig(p.businessType, p.settings);
    assert.equal(cfg.terms.rank, "Rank");
    assert.equal(cfg.features.benchmarks, true);
    assert.equal(isSetupComplete(p.settings), true);
  });
});

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

describe("setup + settings in the database", { skip }, () => {
  const ownerSql = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema: s });
  const tag = uuidv7().slice(-8);
  const u = { owner: `sowner-${tag}`, admin: `sadmin-${tag}` };
  let gym = "";
  const as = <T,>(userId: string, fn: Parameters<typeof withContext<T>>[1]) => withContext({ tenantId: gym, userId }, fn, app);

  before(async () => {
    for (const id of Object.values(u)) await ownerSql`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    gym = await createGym(u.owner, "Setup Test Gym", `setup-${tag}`, app);
    await ownerSql`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${gym}, ${u.admin}, 'admin')`;
  });

  after(async () => {
    for (const t of ["rank", "rank_track", "benchmark", "membership_plan", "program", "discipline", "location", "role_assignment"]) {
      await ownerSql.unsafe(`delete from ${t} where tenant_id = $1`, [gym]);
    }
    await ownerSql`delete from tenant where id = ${gym}`;
    await ownerSql`delete from "user" where id in ${ownerSql(Object.values(u))}`;
    await ownerSql.end();
    await appSql.end();
  });

  test("owner runs setup; rows and settings are written", async () => {
    const plan = planSetup(answers({ disciplines: ["bjj", "strength"], plans: [{ type: "recurring", priceCents: 17500 }] }));
    const r = await as(u.owner, (tx) => applyGymSetup(tx, gym, plan));
    assert.deepEqual(r, { disciplines: 2, programs: 3, rankTracks: 2, benchmarks: 5, plans: 1 });
    const view = await as(u.owner, (tx) => getGymSettings(tx, gym));
    assert.equal(view.businessType, "martial_arts");
    assert.equal(view.config.terms.rank, "Belt");
    assert.ok(isSetupComplete(view.settings));
    const tracks = await as(u.owner, (tx) => listRankTracks(tx, gym));
    const adult = tracks.find((t) => t.audience === "adult")!;
    assert.equal(adult.ranks.length, 5);
    assert.equal(adult.stripes, 16);
  });

  test("re-running setup only adds what's new", async () => {
    const plan = planSetup(answers({ disciplines: ["bjj", "strength", "boxing"], plans: [{ type: "recurring", priceCents: 1 }] }));
    const r = await as(u.owner, (tx) => applyGymSetup(tx, gym, plan));
    assert.deepEqual(r, { disciplines: 1, programs: 2, rankTracks: 0, benchmarks: 0, plans: 0 });
    const [p] = await ownerSql<{ price_cents: number }[]>`select price_cents from membership_plan where tenant_id = ${gym}`;
    assert.equal(p!.price_cents, 17500, "existing plan price untouched");
  });

  test("only the owner can change settings; RLS backs it up", async () => {
    await assert.rejects(as(u.admin, (tx) => updateGymSettings(tx, gym, { announcement: "hi" })), (e) => e instanceof GymError && e.code === "forbidden");
    await as(u.owner, (tx) => updateGymSettings(tx, gym, { announcement: "Open mat Sunday", features: { kids: false }, junk: 1 }));
    const [row] = await ownerSql<{ settings: Record<string, unknown> }[]>`select settings from tenant where id = ${gym}`;
    assert.equal(row!.settings.announcement, "Open mat Sunday");
    assert.equal((row!.settings.features as Record<string, boolean>).kids, false);
    assert.equal((row!.settings.features as Record<string, boolean>).benchmarks, true, "other overrides kept");
    assert.equal("junk" in row!.settings, false);
  });

  test("profile: name and timezone validated", async () => {
    await assert.rejects(as(u.owner, (tx) => updateGymProfile(tx, gym, { name: "X", timezone: "UTC" })), (e) => e instanceof GymError && e.code === "invalid_name");
    await assert.rejects(as(u.owner, (tx) => updateGymProfile(tx, gym, { name: "Good Name", timezone: "Mars/Base" })), (e) => e instanceof GymError && e.code === "invalid_timezone");
    await as(u.owner, (tx) => updateGymProfile(tx, gym, { name: "Renamed Gym", timezone: "America/Denver" }));
    const v = await as(u.owner, (tx) => getGymSettings(tx, gym));
    assert.equal(v.name, "Renamed Gym");
    assert.equal(v.timezone, "America/Denver");
  });

  test("settings changes land in the audit log", async () => {
    const rows = await ownerSql`select 1 from audit_log where tenant_id = ${gym} and table_name = 'tenant' and action = 'update'`;
    assert.ok(rows.length >= 2);
  });

  test("database refuses non-object or huge settings", async () => {
    await assert.rejects(ownerSql`update tenant set settings = '[]'::jsonb where id = ${gym}`);
    await assert.rejects(ownerSql`update tenant set settings = jsonb_build_object('x', repeat(md5(random()::text), 4000)) where id = ${gym}`);
  });
});
