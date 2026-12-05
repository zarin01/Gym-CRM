import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, compareVersions, createApiClient, mustUpdate } from "../src/index.ts";

type Call = { url: string; headers: Record<string, string> };

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (input: URL | string, init?: RequestInit) => {
    calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response(body === undefined ? "not json" : JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("api client", () => {
  test("builds versioned URLs, encodes slugs and skips empty query params", async () => {
    const calls: Call[] = [];
    const api = createApiClient({ baseUrl: "https://app.test/", fetch: fakeFetch(200, { sessions: [] }, calls) });
    await api.schedule("3 lions/x", { from: "2026-12-01T00:00:00.000Z" });
    assert.equal(calls[0]!.url, "https://app.test/api/v1/gyms/3%20lions%2Fx/schedule?from=2026-12-01T00%3A00%3A00.000Z");
  });

  test("sends bearer token and app version when given", async () => {
    const calls: Call[] = [];
    const api = createApiClient({ baseUrl: "https://app.test", getToken: async () => "tok", appVersion: "1.2.0", fetch: fakeFetch(200, {}, calls) });
    await api.me();
    assert.equal(calls[0]!.headers.authorization, "Bearer tok");
    assert.equal(calls[0]!.headers["x-app-version"], "1.2.0");
  });

  test("no token: no authorization header (browser uses the cookie)", async () => {
    const calls: Call[] = [];
    await createApiClient({ baseUrl: "https://app.test", fetch: fakeFetch(200, {}, calls) }).meta();
    assert.equal(calls[0]!.headers.authorization, undefined);
  });

  test("maps error bodies to ApiError", async () => {
    const api = createApiClient({ baseUrl: "https://app.test", fetch: fakeFetch(401, { error: { code: "unauthorized", message: "Sign in" } }) });
    await assert.rejects(api.me(), (e: unknown) => e instanceof ApiError && e.status === 401 && e.code === "unauthorized");
  });

  test("non-JSON errors still become ApiError", async () => {
    const api = createApiClient({ baseUrl: "https://app.test", fetch: fakeFetch(502, undefined) });
    await assert.rejects(api.meta(), (e: unknown) => e instanceof ApiError && e.status === 502 && e.code === "internal");
  });
});

describe("versions", () => {
  test("compares numerically, not as strings", () => {
    assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
    assert.equal(compareVersions("1.2", "1.2.0"), 0);
    assert.equal(compareVersions("1.2.0-beta.1", "1.2.0"), 0);
    assert.equal(compareVersions("0.9.0", "1.0.0"), -1);
  });
  test("mustUpdate only below the minimum", () => {
    assert.equal(mustUpdate("1.3.9", "1.4.0"), true);
    assert.equal(mustUpdate("1.4.0", "1.4.0"), false);
  });
});
