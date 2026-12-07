// Encrypted member data, export, erasure and rate limits, against real Postgres.
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withContext, type Db, type Tx } from "../src/client.ts";
import { erasePerson, exportPerson, soleOwnerGyms } from "../src/privacy.ts";
import { rateLimitHit } from "../src/rate-limit.ts";
import * as s from "../src/schema/index.ts";
import { getSensitive, reencryptSensitive, setSensitive } from "../src/sensitive.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;
const errText = (err: unknown) => String((err as Error).cause ?? "") + String((err as Error).message);

const key1 = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEYS = `1:${key1}`;

describe("privacy", { skip }, () => {
  const owner = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema: s });
  const run = <T>(userId: string, tenantId: string | undefined, fn: (tx: Tx) => Promise<T>) => withContext({ userId, tenantId }, fn, app);

  const tag = uuidv7().slice(-8);
  const A = uuidv7();
  const B = uuidv7();
  const u = { owner: `pown-${tag}`, admin: `padm-${tag}`, coach: `pcoach-${tag}`, member: `pmem-${tag}`, other: `poth-${tag}`, ownerB: `pownB-${tag}` };
  const ada = uuidv7();
  const ben = uuidv7();

  before(async () => {
    for (const id of Object.values(u)) await owner`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    await owner`insert into tenant (id, name, slug) values (${A}, 'Priv A', ${`pa-${tag}`}), (${B}, 'Priv B', ${`pb-${tag}`})`;
    const roles = [[A, u.owner, "owner"], [A, u.admin, "admin"], [A, u.coach, "coach"], [A, u.member, "member"], [A, u.other, "member"], [B, u.ownerB, "owner"]] as const;
    for (const [t, usr, r] of roles) await owner`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${t}, ${usr}, ${r})`;
    await owner`insert into person (id, tenant_id, user_id, first_name, last_name, email, phone, lifecycle_stage)
                values (${ada}, ${A}, ${u.member}, 'Ada', 'Lee', 'ada@example.com', '555-0100', 'member'),
                       (${ben}, ${A}, ${u.other}, 'Ben', 'Ng', 'ben@example.com', null, 'member')`;
  });

  after(async () => {
    for (const t of ["invite", "person_sensitive", "person", "role_assignment"]) await owner.unsafe(`delete from ${t} where tenant_id = any($1)`, [[A, B]]);
    await owner`delete from tenant where id in ${owner([A, B])}`;
    await owner`delete from "user" where id in ${owner(Object.values(u))}`;
    await owner.end();
    await appSql.end();
  });

  const details = { medicalNotes: "Old shoulder injury, no overhead work", emergencyContacts: [{ name: "Sam Lee", phone: "555-0199", relation: "partner" }] };

  test("front desk saves details; only ciphertext reaches the database and audit log", async () => {
    await run(u.admin, A, (tx) => setSensitive(tx, ada, details));
    const [raw] = await owner<{ m: string; e: string }[]>`select medical_notes_enc as m, emergency_contacts_enc as e from person_sensitive where person_id = ${ada}`;
    assert.ok(raw?.m.startsWith("enc:v1:1:"));
    assert.ok(!raw?.m.includes("shoulder") && !raw?.e.includes("Sam"));
    const logs = await owner<{ changes: unknown }[]>`select changes from audit_log where table_name = 'person_sensitive' and tenant_id = ${A}`;
    assert.ok(logs.length > 0);
    assert.ok(logs.every((l) => !JSON.stringify(l.changes).includes("enc:v1")));
  });

  test("coaches and the member read it; other members and gyms don't", async () => {
    assert.deepEqual(await run(u.coach, A, (tx) => getSensitive(tx, ada)), details);
    assert.deepEqual(await run(u.member, A, (tx) => getSensitive(tx, ada)), details);
    assert.equal(await run(u.other, A, (tx) => getSensitive(tx, ada)), null);
    assert.equal(await run(u.ownerB, B, (tx) => getSensitive(tx, ada)), null);
  });

  test("a member can update their own, not someone else's", async () => {
    await run(u.member, A, (tx) => setSensitive(tx, ada, { emergencyContacts: [{ name: "Kim Lee", phone: "555-0123" }] }));
    assert.equal((await run(u.admin, A, (tx) => getSensitive(tx, ada)))?.emergencyContacts[0]?.name, "Kim Lee");
    await assert.rejects(run(u.other, A, (tx) => setSensitive(tx, ada, { medicalNotes: "x" })), (e) => /row-level security/.test(errText(e)));
  });

  test("ciphertext copied onto another person's row won't decrypt", async () => {
    await run(u.admin, A, (tx) => setSensitive(tx, ben, { medicalNotes: "none" }));
    await owner`update person_sensitive set medical_notes_enc = (select medical_notes_enc from person_sensitive where person_id = ${ada}) where person_id = ${ben}`;
    await assert.rejects(run(u.admin, A, (tx) => getSensitive(tx, ben)));
    await run(u.admin, A, (tx) => setSensitive(tx, ben, { medicalNotes: "none" }));
  });

  test("key rotation re-encrypts under the new key", async () => {
    process.env.FIELD_ENCRYPTION_KEYS = `2:${randomBytes(32).toString("base64")},1:${key1}`;
    const n = await run(u.admin, A, (tx) => reencryptSensitive(tx));
    assert.equal(n, 2);
    const [raw] = await owner<{ m: string }[]>`select medical_notes_enc as m from person_sensitive where person_id = ${ada}`;
    assert.ok(raw?.m.startsWith("enc:v1:2:"));
    assert.equal((await run(u.coach, A, (tx) => getSensitive(tx, ada)))?.medicalNotes, details.medicalNotes);
  });

  test("export: managers get everything, decrypted; members only themselves", async () => {
    const out = await run(u.admin, A, (tx) => exportPerson(tx, ada));
    assert.equal(out?.person.firstName, "Ada");
    assert.equal(out?.sensitive?.medicalNotes, details.medicalNotes);
    assert.equal(out?.gym?.name, "Priv A");
    assert.equal((await run(u.member, A, (tx) => exportPerson(tx, ada)))?.person.id, ada);
    assert.equal(await run(u.other, A, (tx) => exportPerson(tx, ada)), null);
    const [ev] = await owner`select actor_user_id from audit_log where action = 'person.exported' and row_id = ${ada} order by id limit 1`;
    assert.equal(ev?.actor_user_id, u.admin);
  });

  test("only owners and admins can erase", async () => {
    await assert.rejects(run(u.coach, A, (tx) => erasePerson(tx, ada)), (e) => /forbidden/.test(errText(e)));
    await assert.rejects(run(u.member, A, (tx) => erasePerson(tx, ada)), (e) => /forbidden/.test(errText(e)));
    await assert.rejects(run(u.ownerB, B, (tx) => erasePerson(tx, ada)), (e) => /person_not_found/.test(errText(e)));
  });

  test("erase scrubs the person, their sensitive data, invites and audit history", async () => {
    await run(u.admin, A, (tx) =>
      tx.insert(s.invite).values({ tenantId: A, email: "ada@example.com", role: "member", tokenHash: `h-${tag}`, expiresAt: new Date(Date.now() + 864e5) }),
    );
    await run(u.owner, A, (tx) => erasePerson(tx, ada));
    const [p] = await owner<{ first_name: string; email: string | null; phone: string | null; user_id: string | null; erased_at: Date | null }[]>`
      select first_name, email, phone, user_id, erased_at from person where id = ${ada}`;
    assert.deepEqual({ ...p, erased_at: !!p?.erased_at }, { first_name: "Erased", email: null, phone: null, user_id: null, erased_at: true });
    assert.equal((await owner`select 1 from person_sensitive where person_id = ${ada}`).length, 0);
    assert.equal((await owner`select 1 from invite where tenant_id = ${A} and email = 'ada@example.com'`).length, 0);
    const history = await owner<{ changes: unknown }[]>`select changes from audit_log where tenant_id = ${A} and (row_id = ${ada} or table_name = 'invite')`;
    const blob = JSON.stringify(history);
    for (const pii of ["Ada", "ada@example.com", "555-0100"]) assert.ok(!blob.includes(pii), `audit still has ${pii}`);
    const [ev] = await owner`select actor_user_id from audit_log where action = 'person.erased' and row_id = ${ada}`;
    assert.equal(ev?.actor_user_id, u.owner);
  });

  test("the erase escape hatch isn't usable from the app role", async () => {
    await assert.rejects(
      run(u.owner, A, async (tx) => {
        await tx.execute(sql`select set_config('app.audit_erasing', 'on', true)`);
        await tx.update(s.auditLog).set({ changes: {} }).where(eq(s.auditLog.tenantId, A));
      }),
      (e) => /permission denied/.test(errText(e)),
    );
    await assert.rejects(owner`update audit_log set changes = '{}' where tenant_id = ${A}`, (e) => /append_only/.test(errText(e)));
  });

  test("sole owners are flagged before deleting their login", async () => {
    assert.deepEqual(await run(u.owner, undefined, soleOwnerGyms), ["Priv A"]);
    assert.deepEqual(await run(u.admin, undefined, soleOwnerGyms), []);
  });

  test("rate limits are shared and atomic", async () => {
    const key = `test:${tag}`;
    const results = await Promise.all(Array.from({ length: 8 }, () => rateLimitHit(key, { window: 60, max: 5 }, app)));
    assert.equal(results.filter((r) => r.allowed).length, 5);
    assert.ok(results.filter((r) => !r.allowed).every((r) => r.retryAfter > 0 && r.retryAfter <= 60));
  });

  test("the app can't read or reset rate-limit counters directly", async () => {
    await assert.rejects(app.execute(sql`delete from rate_limit`), (e) => /permission denied/.test(errText(e)));
    await assert.rejects(app.execute(sql`select * from rate_limit`), (e) => /permission denied/.test(errText(e)));
  });
});
