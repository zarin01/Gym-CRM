import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCsp, isCrossSiteWrite, newNonce } from "./csp.ts";

const own = ["https://app.example.com"];
const req = (method: string, headers: Record<string, string>, pathname = "/api/x") => ({ method, headers: new Headers(headers), pathname, ownOrigins: own });

test("CSP: nonce-only scripts, no framing, no plugins", () => {
  const csp = buildCsp("abc", { dev: false, https: true });
  assert.match(csp, /script-src 'self' 'nonce-abc' 'strict-dynamic'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /upgrade-insecure-requests/);
  assert.doesNotMatch(buildCsp("abc", { dev: false, https: false }), /upgrade-insecure-requests/);
  assert.match(buildCsp("abc", { dev: true, https: false }), /'unsafe-eval'/);
});

test("nonces are random and base64", () => {
  const a = newNonce();
  assert.notEqual(a, newNonce());
  assert.match(a, /^[A-Za-z0-9+/]{22}==$/);
});

test("CSRF: same-origin writes pass, cross-site writes are blocked", () => {
  assert.equal(isCrossSiteWrite(req("POST", { origin: "https://app.example.com" })), false);
  assert.equal(isCrossSiteWrite(req("POST", { origin: "https://evil.example" })), true);
  assert.equal(isCrossSiteWrite(req("POST", { origin: "null", "sec-fetch-site": "cross-site" })), true);
  assert.equal(isCrossSiteWrite(req("DELETE", { "sec-fetch-site": "cross-site" })), true);
  assert.equal(isCrossSiteWrite(req("POST", { "sec-fetch-site": "same-origin" })), false);
  assert.equal(isCrossSiteWrite(req("GET", { origin: "https://evil.example" })), false);
  assert.equal(isCrossSiteWrite(req("POST", { origin: "https://stripe.example" }, "/api/webhooks/stripe"), ["/api/webhooks/"]), false);
  // Not a browser (no Origin, no Fetch Metadata): can't carry a victim's cookies.
  assert.equal(isCrossSiteWrite(req("POST", {})), false);
});
