// Seeds the pilot gym (3 Lions Muay Thai) with fake data for local dev and staging.
//   DATABASE_OWNER_URL=... pnpm db:seed
// Options (env):
//   SEED_SLUG=3lions            gym slug (fails if it already exists; nothing is overwritten)
//   SEED_OWNER_EMAILS=a@x.com   comma list of existing logins to make owners (sign up first)
//   SEED_WEEKS=3                weeks of classes from this Monday
//   SEED_ALLOW_REMOTE=1         required for any non-local database (staging). Never production.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "./schema/index.ts";
import { seedPilotGym } from "./seed-data.ts";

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
  const emails = (process.env.SEED_OWNER_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const owners: string[] = [];
  for (const email of emails) {
    const [u] = await client<{ id: string }[]>`select id from "user" where lower(email) = ${email}`;
    if (!u) throw new Error(`No login with email ${email}. Sign up in the app first, then seed.`);
    owners.push(u.id);
  }
  const r = await seedPilotGym(db, { slug: process.env.SEED_SLUG, weeks: Number(process.env.SEED_WEEKS ?? 3), owners });
  console.log(`Seeded ${r.slug} (${r.tenantId}): ${r.people} people, ${r.sessions} sessions, ${r.bookings} bookings.`);
  if (!owners.length) console.log("Tip: SEED_OWNER_EMAILS=you@example.com gives your login the owner role.");
} catch (err) {
  const msg = String((err as { cause?: unknown }).cause ?? (err as Error).message);
  if (/tenant_slug_unique|duplicate key/.test(msg)) console.error("That gym slug already exists. Use SEED_SLUG=<new-slug> or reset your local DB.");
  else console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
