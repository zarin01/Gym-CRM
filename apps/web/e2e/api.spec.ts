import { expect, test } from "@playwright/test";
import { setUpTwoFactor } from "./helpers";

const run = Date.now().toString(36);
const owner = { name: "Api Owner", email: `api-owner-${run}@example.com`, password: "api-owner-long-password" };
const slug = `api-${run}`;

test.describe("health and public API", () => {
  test("health: app up and database reachable", async ({ request }) => {
    const live = await request.get("/api/health");
    expect(live.status()).toBe(200);
    expect(await live.json()).toMatchObject({ status: "ok" });
    expect(live.headers()["cache-control"]).toContain("no-store");

    const ready = await request.get("/api/health/ready");
    expect(ready.status()).toBe(200);
    expect(await ready.json()).toMatchObject({ status: "ok", checks: { database: "ok" } });
  });

  test("meta is public and versioned", async ({ request }) => {
    const res = await request.get("/api/v1/meta");
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ apiVersion: "v1", minAppVersion: expect.any(String) });
  });

  test("unknown v1 paths and signed-out calls get JSON errors", async ({ request }) => {
    const nope = await request.get("/api/v1/nope");
    expect(nope.status()).toBe(404);
    expect(await nope.json()).toEqual({ error: { code: "not_found", message: expect.any(String) } });

    const me = await request.get("/api/v1/me");
    expect(me.status()).toBe(401);
    expect((await me.json()).error.code).toBe("unauthorized");

    const sched = await request.get("/api/v1/gyms/3lions/schedule");
    expect(sched.status()).toBe(401);
  });
});

test.describe.serial("signed-in API", () => {
  test("me, 2FA rule for managers, schedule and validation", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full name").fill(owner.name);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/gyms$/);
    await page.getByLabel("Gym name").fill("API Muay Thai");
    await page.getByLabel("Web address").fill(slug);
    await page.getByRole("button", { name: "Create gym" }).click();
    await expect(page).toHaveURL(/\/account\/security\?required=1/);

    // page.request shares the browser's cookies (same-origin session).
    const me = await page.request.get("/api/v1/me");
    expect(me.status()).toBe(200);
    const body = await me.json();
    expect(body.user).toMatchObject({ email: owner.email, twoFactorEnabled: false });
    expect(body.gyms).toEqual([{ id: expect.any(String), name: "API Muay Thai", slug, roles: ["owner"] }]);

    // Owners without 2FA are refused, same as the pages.
    const blocked = await page.request.get(`/api/v1/gyms/${slug}/schedule`);
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).error.code).toBe("two_factor_required");

    await setUpTwoFactor(page, owner.password);

    const sched = await page.request.get(`/api/v1/gyms/${slug}/schedule`);
    expect(sched.status()).toBe(200);
    expect(await sched.json()).toMatchObject({ gym: { slug, timezone: expect.any(String) }, sessions: [] });

    const tooLong = await page.request.get(`/api/v1/gyms/${slug}/schedule?from=2026-01-01T00:00:00Z&to=2026-03-01T00:00:00Z`);
    expect(tooLong.status()).toBe(400);
    const backwards = await page.request.get(`/api/v1/gyms/${slug}/schedule?from=2026-02-01&to=2026-01-01`);
    expect(backwards.status()).toBe(400);
    const junk = await page.request.get(`/api/v1/gyms/${slug}/schedule?from=yesterday`);
    expect(junk.status()).toBe(400);

    // A gym that doesn't exist and a gym you're not in look the same.
    const missing = await page.request.get("/api/v1/gyms/no-such-gym-here/schedule");
    expect(missing.status()).toBe(404);
  });
});
