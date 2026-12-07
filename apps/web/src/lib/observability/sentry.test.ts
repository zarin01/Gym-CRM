import { test } from "node:test";
import assert from "node:assert/strict";
import { buildEvent, envelope, parseDsn, parseStack, reportError, stripQuery } from "./sentry.ts";

test("parses a Sentry DSN into the envelope endpoint", () => {
  const d = parseDsn("https://abc123@o1.ingest.us.sentry.io/4507");
  assert.equal(d?.envelopeUrl, "https://o1.ingest.us.sentry.io/api/4507/envelope/?sentry_key=abc123&sentry_version=7");
  assert.equal(parseDsn("not a url"), null);
  assert.equal(parseDsn("http://abc@sentry.io/1"), null);
  assert.equal(parseDsn(undefined), null);
});

test("parses V8 stacks oldest call first and marks library frames", () => {
  const frames = parseStack(
    "Error: boom\n    at inner (/app/.next/server/chunk.js:10:5)\n    at /app/node_modules/next/x.js:3:1\n    at node:internal/process:1:1",
  );
  assert.equal(frames.length, 3);
  assert.equal(frames.at(-1)?.function, "inner");
  assert.equal(frames.at(-1)?.in_app, true);
  assert.equal(frames[1]?.in_app, false);
  assert.equal(frames[0]?.in_app, false);
});

test("never sends query strings, which can hold invite or reset tokens", () => {
  assert.equal(stripQuery("/reset-password?token=secret#x"), "/reset-password");
  const e = buildEvent({ platform: "node", type: "Error", message: "m", route: "/invite/abc?x=1" }, { environment: "test" });
  assert.equal(e.request?.url, "/invite/abc");
  assert.ok(!JSON.stringify(e).includes("x=1"));
});

test("envelope is three JSON lines: header, item header, event", () => {
  const e = buildEvent({ platform: "node", type: "TypeError", message: "bad", userId: "u1" }, { environment: "staging", release: "abc" });
  const lines = envelope("https://k@s.io/1", e).split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.equal(lines[0].event_id, e.event_id);
  assert.equal(lines[1].type, "event");
  assert.equal(lines[2].exception.values[0].type, "TypeError");
  assert.deepEqual(lines[2].user, { id: "u1" });
  assert.equal(lines[2].environment, "staging");
});

test("without a DSN it only logs and never calls the network", async () => {
  delete process.env.SENTRY_DSN;
  let called = false;
  const id = await reportError({ platform: "node", type: "E", message: "m" }, (async () => {
    called = true;
    return new Response();
  }) as typeof fetch);
  assert.equal(id, null);
  assert.equal(called, false);
});

test("with a DSN it posts the envelope and swallows failures", async () => {
  process.env.SENTRY_DSN = "https://k@sentry.example/42";
  let url = "";
  const ok = await reportError({ platform: "node", type: "E", message: "m" }, (async (u: string) => {
    url = u;
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch);
  assert.match(ok ?? "", /^[0-9a-f]{32}$/);
  assert.match(url, /sentry\.example\/api\/42\/envelope/);
  const failed = await reportError({ platform: "node", type: "E", message: "m" }, (async () => {
    throw new Error("network down");
  }) as typeof fetch);
  assert.equal(failed, null);
  delete process.env.SENTRY_DSN;
});
