import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { launch, type TokenStore } from "../src/launch.ts";

function memoryTokens(initial: string | null): TokenStore & { value: string | null } {
  const s = {
    value: initial,
    get: async () => s.value,
    set: async (t: string) => {
      s.value = t;
    },
    clear: async () => {
      s.value = null;
    },
  };
  return s;
}

type Routes = Record<string, [number, unknown]>;
const server = (routes: Routes): typeof fetch =>
  (async (input: URL | string) => {
    const path = new URL(String(input)).pathname;
    const r = routes[path];
    if (!r) return new Response(JSON.stringify({ error: { code: "not_found", message: "x" } }), { status: 404 });
    return new Response(JSON.stringify(r[1]), { status: r[0] });
  }) as typeof fetch;

const meta = (min: string): [number, unknown] => [200, { apiVersion: "v1", minAppVersion: min, serverTime: "2026-12-05T00:00:00Z" }];
const gym = (slug: string) => ({ id: slug, name: slug, slug, roles: ["member"] });
const me = (...slugs: string[]): [number, unknown] => [200, { user: { id: "u", name: "U", email: "u@example.com", twoFactorEnabled: false }, gyms: slugs.map(gym) }];
const base = { baseUrl: "https://app.test", appVersion: "1.2.0" };

describe("launch", () => {
  test("old build is told to update before anything else", async () => {
    const r = await launch({ ...base, tokens: memoryTokens("t"), fetch: server({ "/api/v1/meta": meta("1.3.0") }) });
    assert.deepEqual(r, { screen: "update_required", minAppVersion: "1.3.0" });
  });

  test("network failure shows offline", async () => {
    const r = await launch({ ...base, tokens: memoryTokens("t"), fetch: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
    assert.equal(r.screen, "offline");
  });

  test("no token goes to sign in", async () => {
    const r = await launch({ ...base, tokens: memoryTokens(null), fetch: server({ "/api/v1/meta": meta("1.0.0") }) });
    assert.equal(r.screen, "sign_in");
  });

  test("expired token is cleared and goes to sign in", async () => {
    const tokens = memoryTokens("old");
    const r = await launch({ ...base, tokens, fetch: server({ "/api/v1/meta": meta("1.0.0"), "/api/v1/me": [401, { error: { code: "unauthorized", message: "x" } }] }) });
    assert.equal(r.screen, "sign_in");
    assert.equal(tokens.value, null);
  });

  test("one gym goes straight home; several show the picker unless one was remembered", async () => {
    const one = await launch({ ...base, tokens: memoryTokens("t"), fetch: server({ "/api/v1/meta": meta("1.0.0"), "/api/v1/me": me("3lions") }) });
    assert.deepEqual(one, { screen: "home", gym: gym("3lions") });
    const many = await launch({ ...base, tokens: memoryTokens("t"), fetch: server({ "/api/v1/meta": meta("1.0.0"), "/api/v1/me": me("a", "b") }) });
    assert.equal(many.screen, "pick_gym");
    const remembered = await launch({ ...base, lastGymSlug: "b", tokens: memoryTokens("t"), fetch: server({ "/api/v1/meta": meta("1.0.0"), "/api/v1/me": me("a", "b") }) });
    assert.deepEqual(remembered, { screen: "home", gym: gym("b") });
  });
});
