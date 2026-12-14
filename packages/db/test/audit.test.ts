// Audit log: triggers record who changed what, per gym, and nobody can rewrite it.
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { auditTrail, recordEvent } from "../src/audit.ts";
import { withContext, type Db, type Tx } from "../src/client.ts";
import * as s from "../src/schema/index.ts";
import { newInviteToken } from "../src/tenant.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

const errText = (err: unknown) => String((err as Error).cause ?? "") + String((err as Error).message);

describe("audit log", { skip }, () => {
  const owner = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema: s });
  const run = <T>(userId: string, tenantId: string | undefined, fn: (tx: Tx) => Promise<T>) =>
    withContext({ userId, tenantId }, fn, app);

  const tag = uuidv7().slice(-8);
  const A = uuidv7();
  const B = uuidv7();
  const u = { admin: `admin-${tag}`, coach: `coach-${tag}`, member: `member-${tag}`, ownerB: `ownerB-${tag}` };
  const person = uuidv7();

  before(async () => {
    for (const id of Object.values(u)) await owner`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    await owner`insert into tenant (id, name, slug) values (${A}, 'Audit A', ${`aa-${tag}`}), (${B}, 'Audit B', ${`ab-${tag}`})`;
    for (const [t, usr, r] of [[A, u.admin, "admin"], [A, u.coach, "coach"], [A, u.member, "member"], [B, u.ownerB, "owner"]] as const) {
      await owner`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${t}, ${usr}, ${r})`;
    }
    await owner`insert into person (id, tenant_id, first_name, last_name, lifecycle_stage) values (${person}, ${A}, 'Ada', 'Lee', 'member')`;
  });

  after(async () => {
    for (const t of ["invite", "person", "role_assignment"]) await owner.unsafe(`delete from ${t} where tenant_id = any($1)`, [[A, B]]);
    await owner`delete from tenant where id in ${owner([A, B])}`;
    await owner`delete from "user" where id in ${owner(Object.values(u))}`;
    await owner.end();
    await appSql.end();
  });

  const latest = (table: string, rowId: string) =>
    owner<{ action: string; actor_user_id: string | null; db_role: string; changes: Record<string, unknown> }[]>`
      select action, actor_user_id, db_role, changes from audit_log where table_name = ${table} and row_id = ${rowId} order by id desc limit 1`;

  test("every gym table has the audit trigger", async () => {
    const missing = await owner<{ t: string }[]>`
      select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('audit_log', 'job', 'stripe_event') -- job, stripe_event: plumbing, too busy to log
        and (c.relname = 'tenant' or exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = c.relname and column_name = 'tenant_id'))
        and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'audit')`;
    assert.deepEqual(missing.map((r) => r.t), []);
  });

  test("an update records who changed which columns, old and new", async () => {
    await run(u.admin, A, (tx) => tx.update(s.person).set({ firstName: "Adaline" }).where(eq(s.person.id, person)));
    const [row] = await latest("person", person);
    assert.equal(row?.action, "update");
    assert.equal(row?.actor_user_id, u.admin);
    assert.equal(row?.db_role, "gymcrm_app");
    assert.deepEqual(row?.changes, { first_name: ["Ada", "Adaline"] });
  });

  test("an update that changes nothing is not logged", async () => {
    const before = await owner`select count(*)::int as n from audit_log where row_id = ${person}`;
    await run(u.admin, A, (tx) => tx.update(s.person).set({ firstName: "Adaline" }).where(eq(s.person.id, person)));
    const after = await owner`select count(*)::int as n from audit_log where row_id = ${person}`;
    assert.equal(after[0]?.n, before[0]?.n);
  });

  test("secrets are redacted", async () => {
    const id = uuidv7();
    const { tokenHash } = newInviteToken();
    await run(u.admin, A, (tx) =>
      tx.insert(s.invite).values({ id, tenantId: A, email: "x@example.com", role: "member", tokenHash, expiresAt: new Date(Date.now() + 864e5) }),
    );
    const [row] = await latest("invite", id);
    assert.equal(row?.action, "insert");
    assert.equal(row?.changes.token_hash, "[redacted]");
    assert.equal(row?.changes.email, "x@example.com");
    assert.ok(!JSON.stringify(row?.changes).includes(tokenHash));
  });

  test("changes made outside the app (migrations, seeds) have no actor", async () => {
    await owner`update person set last_name = 'Lee-Smith' where id = ${person}`;
    const [row] = await latest("person", person);
    assert.equal(row?.actor_user_id, null);
    assert.equal(row?.db_role, "gymcrm_owner");
  });

  test("admins read their own gym's log only", async () => {
    const rows = await run(u.admin, A, (tx) => auditTrail(tx, { limit: 200 }));
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => r.tenantId === A));
    assert.deepEqual(await run(u.admin, B, (tx) => auditTrail(tx)), []);
  });

  test("coaches and members can't read the log", async () => {
    assert.deepEqual(await run(u.coach, A, (tx) => auditTrail(tx)), []);
    assert.deepEqual(await run(u.member, A, (tx) => auditTrail(tx)), []);
  });

  test("the app can't write, edit or delete log rows directly", async () => {
    await assert.rejects(
      run(u.admin, A, (tx) => tx.insert(s.auditLog).values({ tenantId: A, dbRole: "x", action: "forged" })),
      (e) => /permission denied/.test(errText(e)),
    );
    await assert.rejects(run(u.admin, A, (tx) => tx.update(s.auditLog).set({ action: "x" })), (e) => /permission denied/.test(errText(e)));
    await assert.rejects(run(u.admin, A, (tx) => tx.delete(s.auditLog)), (e) => /permission denied/.test(errText(e)));
  });

  test("even the database owner can't rewrite history", async () => {
    await assert.rejects(owner`update audit_log set action = 'x' where tenant_id = ${A}`, (e) => /append_only/.test(errText(e)));
    await assert.rejects(owner`delete from audit_log where tenant_id = ${A}`, (e) => /append_only/.test(errText(e)));
    await assert.rejects(owner`truncate audit_log`, (e) => /append_only/.test(errText(e)));
  });

  test("app events are recorded for the caller's gym and user", async () => {
    const rowId = uuidv7();
    await run(u.coach, A, (tx) => recordEvent(tx, "invite.emailed", { table: "invite", rowId, meta: { to: "x@example.com" } }));
    const [row] = await owner<{ tenant_id: string; actor_user_id: string; action: string; changes: unknown }[]>`
      select tenant_id, actor_user_id, action, changes from audit_log where row_id = ${rowId}`;
    assert.deepEqual(row, { tenant_id: A, actor_user_id: u.coach, action: "invite.emailed", changes: { to: "x@example.com" } });
  });

  test("events need a gym the caller belongs to and a valid name", async () => {
    await assert.rejects(run(u.coach, B, (tx) => recordEvent(tx, "x.y")), (e) => /not_in_gym/.test(errText(e)));
    await assert.rejects(run(u.coach, A, (tx) => recordEvent(tx, "Bad Name.x")), (e) => /invalid_action/.test(errText(e)));
  });
});
