import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "./client-ip.ts";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});
const set = (vars: Record<string, string | undefined>) => Object.assign(process.env, vars);

test("on Vercel, only Vercel's own header is trusted", () => {
  set({ VERCEL: "1", CLIENT_IP_HEADER: undefined, NODE_ENV: "production" });
  delete process.env.CLIENT_IP_HEADER;
  const h = new Headers({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "6.6.6.6", "x-vercel-forwarded-for": "1.2.3.4" });
  assert.equal(clientIp(h), "1.2.3.4");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6" })), null);
});

test("elsewhere in production, nothing is trusted unless configured", () => {
  set({ NODE_ENV: "production" });
  delete process.env.VERCEL;
  delete process.env.CLIENT_IP_HEADER;
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "6.6.6.6" })), null);
  set({ CLIENT_IP_HEADER: "CF-Connecting-IP" });
  assert.equal(clientIp(new Headers({ "cf-connecting-ip": "2001:db8::1" })), "2001:db8::1");
});

test("junk values are ignored", () => {
  set({ CLIENT_IP_HEADER: "x-real-ip" });
  assert.equal(clientIp(new Headers({ "x-real-ip": "<script>" })), null);
});
