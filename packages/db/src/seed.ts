// Seeds demo gyms with fake data for local dev, staging and demos.
//   DATABASE_OWNER_URL=... pnpm db:seed
// Options (env):
//   SEED_PRESETS=muay_thai,bjj,fitness  which demo gyms (default: all three)
//   SEED_SLUG=3lions                    slug override (only with a single preset)
//   SEED_OWNER_EMAILS=a@x.com           comma list of existing logins to make owners (sign up first).
//                                       They're also linked to the demo member, Maya Torres, so the
//                                       member app (/app) shows real data for them.
//   SEED_WEEKS=3                        weeks of classes from this Monday
//   SEED_ALLOW_REMOTE=1                 required for any non-local database (staging). Never production.
// Gyms whose slug already exists are left alone (only the login link is added).
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "./schema/index.ts";
import { gymPresets, linkDemoMember, seedGym, type PresetKey } from "./seed-data.ts";
import { seedBilling } from "./billing/seed.ts";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
const host = new URL(url).hostname;
const local = ["localhost", "127.0.0.1", "::1", "db", "postgres"].includes(host);
if (!local && process.env.SEED_ALLOW_REMOTE !== "1") {
  throw new Error(`Refusing to seed ${host}: set SEED_ALLOW_REMOTE=1 for staging. Never seed production.`);
}
if (/prod/i.test(url) || process.env.VERCEL_ENV === "production") throw new Error("Refusing to seed what looks like production.");

const client = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema: s });
try {
  const keys = (process.env.SEED_PRESETS ?? Object.keys(gymPresets).join(","))
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean) as PresetKey[];
  for (const k of keys) if (!(k in gymPresets)) throw new Error(`Unknown preset "${k}". Use: ${Object.keys(gymPresets).join(", ")}`);
  if (process.env.SEED_SLUG && keys.length !== 1) throw new Error("SEED_SLUG only works with a single SEED_PRESETS entry.");

  const emails = (process.env.SEED_OWNER_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const owners: string[] = [];
  for (const email of emails) {
    const [u] = await client<{ id: string }[]>`select id from "user" where lower(email) = ${email}`;
    if (!u) throw new Error(`No login with email ${email}. Sign up in the app first, then seed.`);
    owners.push(u.id);
  }

  for (const key of keys) {
    const preset = gymPresets[key];
    const slug = process.env.SEED_SLUG ?? preset.slug;
    const [existing] = await client<{ id: string }[]>`select id from tenant where slug = ${slug}`;
    if (existing) {
      for (const userId of owners) await linkDemoMember(db, existing.id, userId);
      // Billing came later: add demo billing to gyms seeded before it (once).
      const billing = await seedBilling(db, existing.id);
      console.log(`${slug} already exists: left as is${owners.length ? ", linked your login to its demo member" : ""}${billing ? `, added demo billing (${billing.invoices} receipts)` : ""}.`);
      continue;
    }
    const r = await seedGym(db, preset, { slug, weeks: Number(process.env.SEED_WEEKS ?? 3), owners, members: owners });
    const billing = await seedBilling(db, r.tenantId);
    console.log(`Seeded ${r.slug} (${preset.name}): ${r.people} people, ${r.sessions} sessions, ${r.bookings} bookings, ${billing?.invoices ?? 0} receipts.`);
  }
  if (!owners.length) console.log("Tip: SEED_OWNER_EMAILS=you@example.com gives your login the owner role and the demo member.");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
