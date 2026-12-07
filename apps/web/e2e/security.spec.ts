import { expect, test } from "@playwright/test";
import { setUpTwoFactor, signIn } from "./helpers";
import { lastEmailTo } from "./outbox";

const run = Date.now().toString(36);
const user = { name: "Sam Secure", email: `sam-${run}@example.com`, password: "a-very-long-password" };

test.describe.serial("security", () => {
  test("pages get a nonce CSP and the usual hardening headers", async ({ page }) => {
    const res = await page.goto("/sign-in");
    const h = res!.headers();
    const csp = h["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["cross-origin-opener-policy"]).toBe("same-origin");
    // Next's own scripts carry this request's nonce.
    const scripts = await page.locator("script").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).nonce));
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.every((n) => n === nonce)).toBe(true);
    // A second load gets a different nonce.
    const again = (await page.goto("/sign-in"))!.headers()["content-security-policy"];
    expect(again).not.toContain(`'nonce-${nonce}'`);
  });

  test("cross-site form posts are blocked", async ({ request }) => {
    const res = await request.post("/api/errors", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: "{}" });
    expect(res.status()).toBe(403);
  });

  test("raw Better Auth endpoints are closed (forms go through our checks)", async ({ request, baseURL }) => {
    const res = await request.post("/api/auth/sign-in/email", { headers: { origin: baseURL! }, data: { email: user.email, password: "x" } });
    expect(res.status()).toBe(404);
    expect((await request.get("/api/auth/get-session")).status()).toBe(200);
  });

  test("the job runner needs the cron secret", async ({ request }) => {
    expect((await request.get("/api/jobs/run")).status()).toBe(404);
    expect((await request.get("/api/jobs/run", { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
    const ok = await request.get("/api/jobs/run", { headers: { authorization: "Bearer e2e-cron-secret-0123456789" } });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toHaveProperty("stats");
  });

  test("repeated wrong passwords for one account get rate limited", async ({ page }) => {
    const email = `target-${run}@example.com`;
    await page.setExtraHTTPHeaders({ "x-real-ip": `10.9.${Math.floor(Math.random() * 250)}.7` });
    await page.goto("/sign-in");
    for (let i = 0; i < 11; i++) {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(`wrong-password-${i}`);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByLabel("Email")).toHaveValue(""); // React resets the form when the action returns
    }
    await expect(page.locator("p[role=alert]")).toContainText("Too many attempts");
  });

  test("the honeypot stops form-filling bots", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full name").fill("Bot");
    await page.getByLabel("Email").fill(`bot-${run}@example.com`);
    await page.getByLabel("Password").fill("bot-password-123");
    await page.locator('input[name="company_website"]').fill("https://spam.example", { force: true });
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("Something went wrong");
  });

  test("2FA sign-in, device list, sign out another device, data export", async ({ page, browser }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full name").fill(user.name);
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/gyms$/);

    // Members can opt in to 2FA too.
    await page.goto("/account/security?required=1");
    const secret = await setUpTwoFactor(page, user.password);

    // A second device: password alone isn't enough any more.
    const other = await browser.newContext({ extraHTTPHeaders: { "x-real-ip": "10.200.0.2" } });
    const p2 = await other.newPage();
    await signIn(p2, user.email, user.password);
    await expect(p2).toHaveURL(/\/sign-in\/two-factor/);
    await p2.getByLabel("Code").fill("000000");
    await p2.getByRole("button", { name: "Verify" }).click();
    await expect(p2.locator("p[role=alert]")).toContainText("didn't work");
    await signIn(p2, user.email, user.password, secret);
    await expect(p2).toHaveURL(/\/gyms$/);

    await page.goto("/account/security");
    await expect(page.getByTestId("session-row")).toHaveCount(2);
    await page.getByRole("button", { name: "Sign out everywhere else" }).click();
    await expect(page.getByTestId("session-row")).toHaveCount(1);
    await p2.goto("/gyms");
    await expect(p2).toHaveURL(/\/sign-in/);
    await other.close();

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download my data" }).click();
    const file = await (await download).path();
    const data = JSON.parse(await (await import("node:fs/promises")).readFile(file, "utf8"));
    expect(data.login.email).toBe(user.email);
    expect(data.login.twoFactorEnabled).toBe(true);
  });

  test("password reset emails go out through the job queue", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(user.email);
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await expect(page.getByText(/reset link is on its way/)).toBeVisible();
    const mail = await lastEmailTo(user.email, 10_000);
    expect(mail.subject).toBe("Reset your Gym CRM password");
  });
});
