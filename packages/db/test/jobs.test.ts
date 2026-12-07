// Background job queue against real Postgres.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withContext, type Db } from "../src/client.ts";
import { backoffSeconds, enqueueJob, type Job, jobStats, PermanentJobError, pruneJobs, runJobs } from "../src/jobs.ts";
import * as s from "../src/schema/index.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;
const errText = (err: unknown) => String((err as Error).cause ?? "") + String((err as Error).message);
process.env.FIELD_ENCRYPTION_KEYS ??= `1:${randomBytes(32).toString("base64")}`;

test("backoff doubles from 30s, caps at an hour, with jitter", () => {
  const mid = () => 0.5;
  assert.deepEqual([1, 2, 3, 4].map((a) => backoffSeconds(a, mid)), [30, 60, 120, 240]);
  assert.equal(backoffSeconds(20, mid), 3600);
  assert.equal(backoffSeconds(1, () => 0), 24);
  assert.equal(backoffSeconds(1, () => 1), 36);
});

describe("job queue", { skip }, () => {
  const owner = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 4 });
  const app: Db = drizzle(appSql, { schema: s });
  const tag = uuidv7().slice(-8).replace(/[^a-z]/g, "x");
  const kind = (k: string) => `t${tag}.${k}` as const;
  const A = uuidv7();
  const user = `jobs-${tag}`;

  before(async () => {
    await owner`delete from job where status in ('queued', 'running')`;
    await owner`insert into "user" (id, name, email) values (${user}, 'T', ${`${user}@example.com`})`;
    await owner`insert into tenant (id, name, slug) values (${A}, 'Jobs A', ${`ja-${tag}`})`;
    await owner`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${A}, ${user}, 'admin')`;
  });

  after(async () => {
    await owner`delete from job where kind like ${`t${tag}.%`}`;
    await owner`delete from role_assignment where tenant_id = ${A}`;
    await owner`delete from tenant where id = ${A}`;
    await owner`delete from "user" where id = ${user}`;
    await owner.end();
    await appSql.end();
  });

  const backdate = () => owner`update job set run_at = now() - interval '1 second' where kind like ${`t${tag}.%`} and status = 'queued'`;

  test("a job enqueued in a rolled-back transaction never runs", async () => {
    await assert.rejects(
      withContext({ userId: user, tenantId: A }, async (tx) => {
        await enqueueJob(tx, kind("ghost"), { a: 1 });
        throw new Error("rollback");
      }, app),
    );
    const [r] = await owner`select count(*)::int as n from job where kind = ${kind("ghost")}`;
    assert.equal(r?.n, 0);
  });

  test("jobs run once, carry their gym, and payloads are encrypted at rest", async () => {
    const seen: Job[] = [];
    await withContext({ userId: user, tenantId: A }, (tx) => enqueueJob(tx, kind("hello"), { to: "ada@example.com" }), app);
    const [raw] = await owner<{ payload_enc: string; tenant_id: string }[]>`select payload_enc, tenant_id from job where kind = ${kind("hello")}`;
    assert.ok(!raw?.payload_enc.includes("ada@"));
    assert.equal(raw?.tenant_id, A);
    const res = await runJobs({ [kind("hello")]: async (j) => void seen.push(j) }, { db: app });
    assert.equal(res.done, 1);
    assert.deepEqual(seen[0]?.payload, { to: "ada@example.com" });
    assert.equal(seen[0]?.tenantId, A);
    assert.equal((await runJobs({ [kind("hello")]: async (j) => void seen.push(j) }, { db: app })).done, 0);
  });

  test("same idempotency key, one job", async () => {
    const a = await enqueueJob(app, kind("once"), {}, { key: `k-${tag}` });
    const b = await enqueueJob(app, kind("once"), {}, { key: `k-${tag}` });
    assert.equal(a, b);
  });

  test("failures retry with backoff, then go dead and are reported", async () => {
    let calls = 0;
    const dead: string[] = [];
    await enqueueJob(app, kind("flaky"), {}, { maxAttempts: 3 });
    const handlers = { [kind("flaky")]: async () => { calls++; throw new Error("smtp down"); } };
    const onDead = (j: Job, e: Error) => void (j.kind === kind("flaky") && dead.push(e.message));
    for (let i = 0; i < 3; i++) {
      await runJobs(handlers, { db: app, onDead });
      await backdate();
    }
    assert.equal(calls, 3);
    assert.deepEqual(dead, ["smtp down"]);
    const [j] = await owner`select status, attempts, last_error from job where kind = ${kind("flaky")}`;
    assert.deepEqual({ ...j }, { status: "dead", attempts: 3, last_error: "Error: smtp down" });
  });

  test("a retry is scheduled in the future, not immediately", async () => {
    await enqueueJob(app, kind("later"), {});
    await runJobs({ [kind("later")]: async () => { throw new Error("x"); } }, { db: app });
    const [j] = await owner<{ status: string; wait: number }[]>`select status, extract(epoch from run_at - now())::int as wait from job where kind = ${kind("later")}`;
    assert.equal(j?.status, "queued");
    assert.ok(j!.wait >= 20 && j!.wait <= 40, `wait ${j?.wait}`);
  });

  test("permanent errors and unknown kinds go straight to dead", async () => {
    await enqueueJob(app, kind("bad"), {});
    await enqueueJob(app, kind("nohandler"), {});
    const dead: string[] = [];
    await runJobs({ [kind("bad")]: async () => { throw new PermanentJobError("no such member"); } }, { db: app, onDead: (j) => void dead.push(j.kind) });
    assert.deepEqual(dead.sort(), [kind("bad"), kind("nohandler")].sort());
  });

  test("a job whose worker died is picked up again after its lease", async () => {
    await enqueueJob(app, kind("crash"), {});
    await app.execute(sql`select * from app_job_claim(10, 1)`);
    await owner`update job set locked_until = now() - interval '1 second' where kind = ${kind("crash")}`;
    const res = await runJobs({ [kind("crash")]: async () => {} }, { db: app });
    assert.equal(res.done, 1);
    const [j] = await owner`select attempts from job where kind = ${kind("crash")}`;
    assert.equal(j?.attempts, 2);
  });

  test("two workers never run the same job", async () => {
    for (let i = 0; i < 20; i++) await enqueueJob(app, kind("race"), { i });
    const ran: number[] = [];
    const h = { [kind("race")]: async (j: Job) => { ran.push((j.payload as { i: number }).i); await new Promise((r) => setTimeout(r, 5)); } };
    await Promise.all([runJobs(h, { db: app }), runJobs(h, { db: app }), runJobs(h, { db: app })]);
    assert.equal(ran.length, 20);
    assert.equal(new Set(ran).size, 20);
  });

  test("stats and pruning", async () => {
    const st = await jobStats(app);
    assert.ok(st.dead >= 3);
    await owner`update job set finished_at = now() - interval '8 days' where kind = ${kind("hello")}`;
    assert.ok((await pruneJobs(app)) >= 1);
    const [r] = await owner`select count(*)::int as n from job where kind = ${kind("hello")}`;
    assert.equal(r?.n, 0);
  });

  test("the app role can't touch the job table directly", async () => {
    await assert.rejects(app.execute(sql`select * from job`), (e) => /permission denied/.test(errText(e)));
    await assert.rejects(app.execute(sql`update job set status = 'done'`), (e) => /permission denied/.test(errText(e)));
  });
});
