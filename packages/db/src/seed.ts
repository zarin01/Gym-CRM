// Seeds the pilot tenant for local dev. Runs as the owner role because creating
// a tenant happens before any tenant context exists.
//   DATABASE_OWNER_URL=... pnpm db:seed
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "./schema/index.ts";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
const client = postgres(url, { max: 1 });
const db = drizzle(client, { schema: s });

await db.transaction(async (tx) => {
  const [t] = await tx.insert(s.tenant).values({ name: "3 Lions Muay Thai", slug: "3lions" }).returning();
  const tenantId = t!.id;
  const [loc] = await tx.insert(s.location).values({ tenantId, name: "3 Lions Main" }).returning();
  const [mt] = await tx.insert(s.discipline).values({ tenantId, name: "Muay Thai", family: "striking" }).returning();
  const progs = await tx
    .insert(s.program)
    .values([
      { tenantId, disciplineId: mt!.id, locationId: loc!.id, name: "Adult Muay Thai", ageGroup: "adults" },
      { tenantId, disciplineId: mt!.id, locationId: loc!.id, name: "Kids Muay Thai", ageGroup: "kids" },
    ])
    .returning();
  await tx.insert(s.membershipPlan).values([
    { tenantId, name: "Unlimited Adult", type: "recurring", priceCents: 17900, interval: "month" },
    { tenantId, name: "Kids Program", type: "recurring", priceCents: 14900, interval: "month" },
    { tenantId, name: "10-Class Punch Card", type: "punch_card", priceCents: 20000, credits: 10 },
  ]);
  for (const p of progs) {
    await tx.insert(s.rankTrack).values({
      tenantId,
      disciplineId: mt!.id,
      programId: p.id,
      name: p.name,
      audience: p.ageGroup === "kids" ? "kids" : "adult",
      presetSource: "muay_thai_armband",
    });
  }
  console.log(`Seeded tenant ${t!.slug} (${tenantId})`);
});
await client.end();
