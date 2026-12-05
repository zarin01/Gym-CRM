import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emailConfig, EmailError, inviteEmail, outbox, passwordResetEmail, receiptEmail, sendEmail } from "../src/index.ts";

const reset = passwordResetEmail({ name: "Sam Rivera", url: "https://app.example.com/reset-password?token=t0k", expiresInMinutes: 60 });
const msg = { ...reset, to: "sam@example.com" };

const neverFetch = (async () => {
  throw new Error("network must not be used");
}) as typeof fetch;

test("defaults to the log transport, which never touches the network", async () => {
  const cfg = emailConfig({});
  assert.equal(cfg.transport, "log");
  const r = await sendEmail(msg, cfg, neverFetch);
  assert.equal(r.transport, "log");
  assert.equal(outbox.at(-1)?.to, "sam@example.com");
  assert.match(outbox.at(-1)?.text ?? "", /token=t0k/);
});

test("log transport can save emails to a folder (used by e2e tests)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "outbox-"));
  await sendEmail(msg, emailConfig({ EMAIL_OUTBOX_DIR: dir }), neverFetch);
  const [file] = await readdir(dir);
  const saved = JSON.parse(await readFile(join(dir, file!), "utf8"));
  assert.equal(saved.subject, "Reset your Gym CRM password");
});

test("resend refuses to run outside production without a redirect inbox", async () => {
  const cfg = emailConfig({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_test", VERCEL_ENV: "preview" });
  await assert.rejects(sendEmail(msg, cfg, neverFetch), EmailError);
});

test("staging/preview redirect every email to one inbox", async () => {
  let sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> } | undefined;
  const fake = (async (url: string, init: RequestInit) => {
    sent = { url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> };
    return Response.json({ id: "em_1" });
  }) as unknown as typeof fetch;
  const cfg = emailConfig({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_test", EMAIL_REDIRECT_TO: "qa@example.com", VERCEL_ENV: "preview" });
  const r = await sendEmail({ ...msg, idempotencyKey: "reset:1", tags: { kind: "password_reset" } }, cfg, fake);
  assert.equal(r.to, "qa@example.com");
  assert.equal(r.redirectedFrom, "sam@example.com");
  assert.equal(sent?.url, "https://api.resend.com/emails");
  assert.deepEqual(sent?.body.to, ["qa@example.com"]);
  assert.match(String(sent?.body.subject), /^\[to sam@example.com\]/);
  assert.deepEqual(sent?.body.tags, [{ name: "kind", value: "password_reset" }]);
  assert.equal(sent?.headers["idempotency-key"], "reset:1");
  assert.equal(sent?.headers.authorization, "Bearer re_test");
});

test("production sends to the real recipient and surfaces API errors", async () => {
  let to: unknown;
  const ok = (async (_: string, init: RequestInit) => {
    to = JSON.parse(String(init.body)).to;
    return Response.json({ id: "em_2" });
  }) as unknown as typeof fetch;
  const cfg = emailConfig({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_live", VERCEL_ENV: "production" });
  assert.equal((await sendEmail(msg, cfg, ok)).id, "em_2");
  assert.deepEqual(to, ["sam@example.com"]);
  const bad = (async () => new Response("domain not verified", { status: 403 })) as typeof fetch;
  await assert.rejects(sendEmail(msg, cfg, bad), /Resend 403/);
});

test("rejects bad recipients and tags", async () => {
  await assert.rejects(sendEmail({ ...msg, to: "nope" }, emailConfig({}), neverFetch), EmailError);
  await assert.rejects(sendEmail({ ...msg, tags: { "bad tag": "x" } }, emailConfig({}), neverFetch), EmailError);
});

test("templates escape user-provided text", () => {
  const r = inviteEmail({ gymName: "<script>x</script> Gym", inviterName: 'Eve "o', roleLabel: "Admin", url: "https://a.example/invite/x", expiresInDays: 7 });
  assert.ok(!r.html.includes("<script>x"));
  assert.ok(r.html.includes("&lt;script&gt;"));
  assert.match(r.text, /as an admin/);
});

test("templates refuse non-http links", () => {
  assert.throws(() => passwordResetEmail({ url: "javascript:alert(1)", expiresInMinutes: 60 }));
});

test("receipts total lines and tax in the gym's currency and timezone", () => {
  const r = receiptEmail({
    gymName: "3 Lions",
    memberName: "Sam Rivera",
    receiptNumber: "R-1",
    paidAt: new Date("2026-12-01T06:00:00Z"),
    timezone: "America/Los_Angeles",
    currency: "USD",
    lines: [{ description: "Unlimited", amountCents: 17900 }, { description: "Wraps", amountCents: 1200 }],
    taxCents: 99,
  });
  assert.equal(r.subject, "Receipt from 3 Lions: $191.99");
  assert.match(r.text, /Nov 30, 2026/);
  assert.match(r.text, /Total paid: \$191\.99/);
});
