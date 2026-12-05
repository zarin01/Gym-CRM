// Tenant isolation and role rules, tested against a real migrated Postgres:
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
// Gate A in the buildout plan: these must stay green before any release.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withContext, type Db, type Tx } from "../src/client.ts";
import * as s from "../src/schema/index.ts";
import { acceptInvite, createGym, currentRoles, GymError, myGyms, newInviteToken } from "../src/tenant.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

/** Postgres rejected the write because of a policy (or a policy-checking function). */
const rlsDenied = (err: unknown) => {
  const msg = String((err as Error).cause ?? "") + String((err as Error).message);
  return /row-level security/.test(msg);
};

describe("access control", { skip }, () => {
  const owner = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 4 });
  const app: Db = drizzle(appSql, { schema: s });
  const run = <T>(userId: string, tenantId: string | undefined, fn: (tx: Tx) => Promise<T>) =>
    withContext({ userId, tenantId }, fn, app);

  const tag = uuidv7().slice(-8);
  const A = uuidv7();
  const B = uuidv7();
  const u = Object.fromEntries(
    ["ownerA", "adminA", "deskA", "coachA", "parentA", "memberA", "ownerB", "newbie", "stranger"].map((k) => [k, `${k}-${tag}`]),
  ) as Record<string, string>;
  const p = { parent: uuidv7(), kid1: uuid(), kid2: uuid(), member: uuidv7(), personB: uuidv7() };
  function uuid() {
    return uuidv7();
  }
  let sessionA = "";

  before(async () => {
    for (const [k, id] of Object.entries(u)) {
      await owner`insert into "user" (id, name, email) values (${id}, ${`${k} Test`}, ${`${k}-${tag}@example.com`})`;
    }
    await owner`insert into tenant (id, name, slug) values (${A}, 'Gym A', ${`a-${tag}`}), (${B}, 'Gym B', ${`b-${tag}`})`;
    const roles: [string, string, string][] = [
      [A, u.ownerA!, "owner"], [A, u.adminA!, "admin"], [A, u.deskA!, "front_desk"], [A, u.coachA!, "coach"],
      [A, u.parentA!, "member"], [A, u.memberA!, "member"], [B, u.ownerB!, "owner"],
    ];
    for (const [t, usr, r] of roles) await owner`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${t}, ${usr}, ${r})`;

    await owner`insert into person (id, tenant_id, user_id, first_name, last_name, lifecycle_stage) values
      (${p.parent}, ${A}, ${u.parentA!}, 'Pat', 'Parent', 'member'),
      (${p.kid1}, ${A}, null, 'Kid', 'One', 'member'),
      (${p.kid2}, ${A}, null, 'Kid', 'Two', 'member'),
      (${p.member}, ${A}, ${u.memberA!}, 'Mo', 'Member', 'member'),
      (${p.personB}, ${B}, null, 'Bea', 'B', 'member')`;
    const hh = uuidv7();
    await owner`insert into household (id, tenant_id, name, billing_owner_person_id) values (${hh}, ${A}, 'Parent family', ${p.parent})`;
    await owner`insert into household_member (id, tenant_id, household_id, person_id, relation) values
      (${uuidv7()}, ${A}, ${hh}, ${p.parent}, 'self'), (${uuidv7()}, ${A}, ${hh}, ${p.kid1}, 'child'), (${uuidv7()}, ${A}, ${hh}, ${p.kid2}, 'child')`;
    const plan = uuidv7();
    await owner`insert into membership_plan (id, tenant_id, name, type, price_cents, interval) values (${plan}, ${A}, 'Family', 'recurring', 38900, 'month')`;
    await owner`insert into membership (id, tenant_id, person_id, plan_id, start_date) values
      (${uuidv7()}, ${A}, ${p.parent}, ${plan}, '2026-01-01'), (${uuidv7()}, ${A}, ${p.member}, ${plan}, '2026-01-01')`;
    const disc = uuidv7();
    const ct = uuidv7();
    const loc = uuidv7();
    sessionA = uuidv7();
    await owner`insert into discipline (id, tenant_id, name, family) values (${disc}, ${A}, 'Muay Thai', 'striking')`;
    await owner`insert into location (id, tenant_id, name) values (${loc}, ${A}, 'Main')`;
    await owner`insert into class_type (id, tenant_id, discipline_id, name) values (${ct}, ${A}, ${disc}, 'Kids MT')`;
    await owner`insert into class_session (id, tenant_id, class_type_id, location_id, starts_at) values (${sessionA}, ${A}, ${ct}, ${loc}, now() + interval '1 day')`;
  });

  after(async () => {
    const ids = [A, B];
    const created = await owner<{ id: string }[]>`select tenant_id as id from role_assignment where user_id in ${owner(Object.values(u))}`;
    const all = [...new Set([...ids, ...created.map((r) => r.id)])];
    for (const t of [
      "booking", "attendance", "class_session", "class_type", "location", "discipline", "membership", "membership_plan",
      "household_member", "household", "invite", "person", "role_assignment",
    ]) {
      await owner.unsafe(`delete from ${t} where tenant_id = any($1)`, [all]);
    }
    await owner`delete from tenant where id = any(${all})`;
    await owner`delete from "user" where id in ${owner(Object.values(u))}`;
    await owner.end();
    await appSql.end();
  });

  // ---------- structure ----------

  test("every table with tenant_id has RLS and a restrictive tenant policy", async () => {
    const rows = await owner<{ t: string; rls: boolean; restrictive: number }[]>`
      select c.relname as t, c.relrowsecurity as rls,
        (select count(*)::int from pg_policies p where p.tablename = c.relname and p.permissive = 'RESTRICTIVE') as restrictive
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = c.relname and column_name = 'tenant_id')`;
    assert.ok(rows.length >= 18, `expected tenant tables, found ${rows.length}`);
    assert.deepEqual(rows.filter((r) => !r.rls || r.restrictive === 0).map((r) => r.t), []);
  });

  test("the app role cannot bypass RLS", async () => {
    const [r] = await appSql<{ rolbypassrls: boolean; rolsuper: boolean }[]>`select rolbypassrls, rolsuper from pg_roles where rolname = current_user`;
    assert.equal(r?.rolbypassrls, false);
    assert.equal(r?.rolsuper, false);
  });

  // ---------- tenant isolation ----------

  test("no context sees nothing", async () => {
    assert.equal((await app.select().from(s.person)).length, 0);
  });

  test("a user with no role at a gym sees nothing there", async () => {
    const rows = await run(u.ownerB!, A, (tx) => tx.select().from(s.person));
    assert.equal(rows.length, 0);
    assert.deepEqual(await run(u.ownerB!, A, currentRoles), []);
  });

  test("an owner only sees their own gym", async () => {
    const rows = await run(u.ownerA!, A, (tx) => tx.select().from(s.person));
    assert.equal(rows.length, 4);
    assert.ok(rows.every((r) => r.tenantId === A));
  });

  test("an owner cannot write into another gym", async () => {
    await assert.rejects(run(u.ownerA!, A, (tx) => tx.insert(s.person).values({ tenantId: B, firstName: "X", lastName: "Y" })), rlsDenied);
    const n = await run(u.ownerA!, A, (tx) => tx.update(s.person).set({ firstName: "Hacked" }).where(eq(s.person.tenantId, B)).returning());
    assert.equal(n.length, 0);
  });

  test("tenant context does not leak to the next transaction", async () => {
    await run(u.ownerA!, A, (tx) => tx.select().from(s.person));
    assert.equal((await app.select().from(s.person)).length, 0);
  });

  // ---------- roles ----------

  test("roles come from the database, not the caller", async () => {
    assert.deepEqual(await run(u.coachA!, A, currentRoles), ["coach"]);
  });

  test("coach sees people but not memberships or billing", async () => {
    assert.equal((await run(u.coachA!, A, (tx) => tx.select().from(s.person))).length, 4);
    assert.equal((await run(u.coachA!, A, (tx) => tx.select().from(s.membership))).length, 0);
    assert.equal((await run(u.deskA!, A, (tx) => tx.select().from(s.membership))).length, 2);
  });

  test("a member sees only themselves", async () => {
    const rows = await run(u.memberA!, A, (tx) => tx.select().from(s.person));
    assert.deepEqual(rows.map((r) => r.id), [p.member]);
    const ms = await run(u.memberA!, A, (tx) => tx.select().from(s.membership));
    assert.deepEqual(ms.map((m) => m.personId), [p.member]);
  });

  test("a parent sees themselves and their kids, nobody else", async () => {
    const rows = await run(u.parentA!, A, (tx) => tx.select().from(s.person));
    assert.deepEqual(rows.map((r) => r.id).sort(), [p.parent, p.kid1, p.kid2].sort());
  });

  test("a parent can book their kid, but not someone else", async () => {
    await run(u.parentA!, A, (tx) => tx.insert(s.booking).values({ tenantId: A, sessionId: sessionA, personId: p.kid1 }));
    await assert.rejects(
      run(u.parentA!, A, (tx) => tx.insert(s.booking).values({ tenantId: A, sessionId: sessionA, personId: p.member })),
      rlsDenied,
    );
  });

  test("members can't add people, read invites or change gym setup", async () => {
    await assert.rejects(run(u.memberA!, A, (tx) => tx.insert(s.person).values({ tenantId: A, firstName: "X", lastName: "Y" })), rlsDenied);
    assert.equal((await run(u.memberA!, A, (tx) => tx.select().from(s.invite))).length, 0);
    const n = await run(u.memberA!, A, (tx) => tx.update(s.membershipPlan).set({ priceCents: 1 }).returning());
    assert.equal(n.length, 0);
  });

  test("a member can't give themselves a role", async () => {
    await assert.rejects(
      run(u.memberA!, A, (tx) => tx.insert(s.roleAssignment).values({ tenantId: A, userId: u.memberA!, role: "admin" })),
      rlsDenied,
    );
  });

  test("an admin can grant coach but not owner; an owner can grant owner", async () => {
    await run(u.adminA!, A, (tx) => tx.insert(s.roleAssignment).values({ tenantId: A, userId: u.memberA!, role: "coach" }));
    await assert.rejects(
      run(u.adminA!, A, (tx) => tx.insert(s.roleAssignment).values({ tenantId: A, userId: u.adminA!, role: "owner" })),
      rlsDenied,
    );
    const removed = await run(u.adminA!, A, (tx) => tx.delete(s.roleAssignment).where(eq(s.roleAssignment.userId, u.ownerA!)).returning());
    assert.equal(removed.length, 0, "admin must not remove the owner");
    await run(u.ownerA!, A, (tx) => tx.insert(s.roleAssignment).values({ tenantId: A, userId: u.adminA!, role: "owner" }));
    await run(u.ownerA!, A, (tx) => tx.delete(s.roleAssignment).where(sql`user_id = ${u.adminA!} and role = 'owner'`));
  });

  // ---------- invites ----------

  const makeInvite = (by: string, email: string, role: s.InviteRole, extra: Partial<typeof s.invite.$inferInsert> = {}) => {
    const { token, tokenHash } = newInviteToken();
    return run(by, A, (tx) =>
      tx.insert(s.invite).values({ tenantId: A, email, role, tokenHash, invitedByUserId: by, expiresAt: new Date(Date.now() + 864e5), ...extra }),
    ).then(() => token);
  };

  test("front desk can invite members but not staff", async () => {
    await makeInvite(u.deskA!, "m@example.com", "member");
    await assert.rejects(makeInvite(u.deskA!, "c@example.com", "coach"), rlsDenied);
    await assert.rejects(makeInvite(u.adminA!, "o@example.com", "owner"), rlsDenied);
  });

  test("accepting an invite grants the role and creates a person", async () => {
    const token = await makeInvite(u.ownerA!, `newbie-${tag}@EXAMPLE.com`, "coach");
    const res = await acceptInvite(u.newbie!, token, app);
    assert.equal(res.tenantId, A);
    assert.equal(res.role, "coach");
    assert.deepEqual(await run(u.newbie!, A, currentRoles), ["coach"]);
    const gyms = await myGyms(u.newbie!, app);
    assert.deepEqual(gyms.map((g) => g.id), [A]);
  });

  test("an invite works once", async () => {
    const token = await makeInvite(u.ownerA!, `stranger-${tag}@example.com`, "member");
    await acceptInvite(u.stranger!, token, app);
    await assert.rejects(acceptInvite(u.stranger!, token, app), (e) => e instanceof GymError && e.code === "invite_invalid");
  });

  test("an invite can't be used by a different email", async () => {
    const token = await makeInvite(u.ownerA!, "someone-else@example.com", "admin");
    await assert.rejects(acceptInvite(u.ownerB!, token, app), (e) => e instanceof GymError && e.code === "invite_email_mismatch");
    assert.deepEqual(await run(u.ownerB!, A, currentRoles), []);
  });

  test("expired and revoked invites are rejected", async () => {
    const expired = await makeInvite(u.ownerA!, `ownerb-${tag}@example.com`, "member", { expiresAt: new Date(Date.now() - 1000) });
    await assert.rejects(acceptInvite(u.ownerB!, expired, app), (e) => e instanceof GymError && e.code === "invite_invalid");
    const revoked = await makeInvite(u.ownerA!, `ownerb-${tag}@example.com`, "member", { revokedAt: new Date() });
    await assert.rejects(acceptInvite(u.ownerB!, revoked, app), (e) => e instanceof GymError && e.code === "invite_invalid");
  });

  test("a garbage token is rejected", async () => {
    await assert.rejects(acceptInvite(u.ownerB!, "not-a-real-token", app), (e) => e instanceof GymError && e.code === "invite_invalid");
  });

  // ---------- creating a gym ----------

  test("creating a gym makes the caller its owner; slugs are unique", async () => {
    const slug = `new-${tag}`;
    const id = await createGym(u.stranger!, "New Gym", slug, app);
    assert.deepEqual(await run(u.stranger!, id, currentRoles), ["owner"]);
    await assert.rejects(createGym(u.ownerB!, "Copy", slug, app), (e) => e instanceof GymError && e.code === "slug_taken");
    await assert.rejects(createGym(u.ownerB!, "Bad", "Bad Slug!", app), (e) => e instanceof GymError && e.code === "invalid_slug");
  });

  test("the tenant row itself is only visible to its members", async () => {
    assert.equal((await run(u.ownerB!, A, (tx) => tx.select().from(s.tenant))).length, 0);
    assert.equal((await run(u.memberA!, A, (tx) => tx.select().from(s.tenant))).length, 1);
  });
});
