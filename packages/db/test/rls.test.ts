// Tenant isolation tests. These run against a real, migrated Postgres:
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
// Gate A in the buildout plan: these must stay green before any release.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withTenant, type Db } from "../src/client.ts";
import * as schema from "../src/schema/index.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;

describe("row-level security", { skip }, () => {
  const owner = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 2 });
  const app: Db = drizzle(appSql, { schema });
  const a = uuidv7();
  const b = uuidv7();

  before(async () => {
    await owner`insert into tenant (id, name, slug) values (${a}, 'Gym A', ${"a-" + a}), (${b}, 'Gym B', ${"b-" + b})`;
    await owner`insert into person (id, tenant_id, first_name, last_name) values
      (${uuidv7()}, ${a}, 'Ana', 'A'), (${uuidv7()}, ${b}, 'Ben', 'B')`;
  });

  after(async () => {
    await owner`delete from person where tenant_id in (${a}, ${b})`;
    await owner`delete from tenant where id in (${a}, ${b})`;
    await owner.end();
    await appSql.end();
  });

  test("every table with tenant_id has RLS enabled and a policy", async () => {
    const rows = await owner<{ table_name: string; rls: boolean; policies: number }[]>`
      select c.relname as table_name, c.relrowsecurity as rls,
             (select count(*)::int from pg_policies p where p.tablename = c.relname) as policies
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = c.relname and column_name = 'tenant_id')`;
    assert.ok(rows.length >= 15, `expected tenant tables, found ${rows.length}`);
    const bad = rows.filter((r) => !r.rls || r.policies === 0).map((r) => r.table_name);
    assert.deepEqual(bad, [], `tables missing RLS: ${bad.join(", ")}`);
  });

  test("the app role cannot bypass RLS", async () => {
    const [r] = await appSql<{ rolbypassrls: boolean; rolsuper: boolean }[]>`
      select rolbypassrls, rolsuper from pg_roles where rolname = current_user`;
    assert.equal(r?.rolbypassrls, false);
    assert.equal(r?.rolsuper, false);
  });

  test("no tenant context sees nothing", async () => {
    const rows = await app.select().from(schema.person);
    assert.equal(rows.length, 0);
  });

  test("a tenant only sees its own people", async () => {
    const rows = await withTenant(a, (tx) => tx.select().from(schema.person), app);
    assert.deepEqual(rows.map((r) => r.firstName), ["Ana"]);
    const tenants = await withTenant(a, (tx) => tx.select().from(schema.tenant), app);
    assert.deepEqual(tenants.map((t) => t.id), [a]);
  });

  test("a tenant cannot write rows for another tenant", async () => {
    await assert.rejects(
      withTenant(a, (tx) => tx.insert(schema.person).values({ tenantId: b, firstName: "X", lastName: "Y" }), app),
      (err: Error) => /row-level security/.test(String((err.cause as Error | undefined)?.message ?? err.message)),
    );
  });

  test("a tenant cannot update another tenant's rows", async () => {
    const updated = await withTenant(
      a,
      (tx) => tx.update(schema.person).set({ firstName: "Hacked" }).where(eq(schema.person.tenantId, b)).returning(),
      app,
    );
    assert.equal(updated.length, 0);
  });

  test("tenant context does not leak to the next transaction", async () => {
    await withTenant(a, (tx) => tx.select().from(schema.person), app);
    const rows = await app.select().from(schema.person);
    assert.equal(rows.length, 0);
  });
});

describe("tenant lookup functions", { skip }, () => {
  test("app role can resolve a slug but still can't read the tenant table", async () => {
    const owner = postgres(ownerUrl ?? "", { max: 1 });
    const appSql = postgres(appUrl ?? "", { max: 1 });
    const id = uuidv7();
    try {
      await owner`insert into tenant (id, name, slug) values (${id}, 'Lookup', ${"lk-" + id})`;
      const [r] = await appSql<{ id: string }[]>`select app_tenant_id_by_slug(${"lk-" + id}) as id`;
      assert.equal(r?.id, id);
      const direct = await appSql`select * from tenant where id = ${id}`;
      assert.equal(direct.length, 0);
    } finally {
      await owner`delete from tenant where id = ${id}`;
      await owner.end();
      await appSql.end();
    }
  });
});
