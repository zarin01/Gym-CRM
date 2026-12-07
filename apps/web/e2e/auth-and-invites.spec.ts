import { expect, test, type Page } from "@playwright/test";
import { setUpTwoFactor } from "./helpers";

const run = Date.now().toString(36);
const owner = { name: "Olive Owner", email: `owner-${run}@example.com`, password: "correct-horse-battery" };
const coach = { name: "Cody Coach", email: `coach-${run}@example.com`, password: "another-long-password" };
const slug = `gym-${run}`;

async function signUp(page: Page, u: typeof owner, next?: string) {
  await page.goto(next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up");
  await page.getByLabel("Full name").fill(u.name);
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Password").fill(u.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(next ? new RegExp(next) : /\/gyms$/);
}

test.describe.serial("sign-up, gym setup and invites", () => {
  let inviteLink = "";

  test("protected pages send you to sign in", async ({ page }) => {
    await page.goto("/gyms");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fgyms/);
  });

  test("owner signs up, creates a gym and invites a coach", async ({ page }) => {
    await signUp(page, owner);
    await page.getByLabel("Gym name").fill("E2E Muay Thai");
    await page.getByLabel("Web address").fill(slug);
    await page.getByRole("button", { name: "Create gym" }).click();
    // Owners must turn on two-step sign-in before they get in.
    await setUpTwoFactor(page, owner.password);
    await page.getByRole("link", { name: "Continue to your gym" }).click();
    await expect(page).toHaveURL(new RegExp(`/g/${slug}$`));
    await expect(page.getByText("You're signed in as Owner")).toBeVisible();

    await page.getByRole("link", { name: "Team & invites" }).first().click();
    await page.getByLabel("Email").fill(coach.email);
    await page.getByLabel("Role").selectOption("coach");
    await page.getByRole("button", { name: "Send invite" }).click();
    inviteLink = await page.getByTestId("invite-link").inputValue();
    expect(inviteLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByRole("cell", { name: coach.email })).toBeVisible();
  });

  test("wrong password gets a generic error", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  });

  test("coach accepts the invite and lands in the gym as Coach", async ({ page }) => {
    const path = new URL(inviteLink).pathname;
    await page.goto(path);
    await page.getByRole("link", { name: "Create account" }).click();
    await page.getByLabel("Full name").fill(coach.name);
    await page.getByLabel("Email").fill(coach.email);
    await page.getByLabel("Password").fill(coach.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(new RegExp(path));
    await page.getByRole("button", { name: "Join gym" }).click();
    await expect(page).toHaveURL(new RegExp(`/g/${slug}$`));
    await expect(page.getByText("You're signed in as Coach")).toBeVisible();

    // Coaches can't manage the team: no link, and the page 404s.
    await expect(page.getByRole("link", { name: "Team & invites" })).toHaveCount(0);
    const res = await page.goto(`/g/${slug}/team`);
    expect(res?.status()).toBe(404);

    // The invite is single use.
    await page.goto(path);
    await page.getByRole("button", { name: "Join gym" }).click();
    await expect(page.getByText(/already used/)).toBeVisible();
  });

  test("someone outside the gym gets a 404, not a hint it exists", async ({ page }) => {
    await signUp(page, { name: "Nosy Person", email: `nosy-${run}@example.com`, password: "yet-another-password" });
    const res = await page.goto(`/g/${slug}`);
    expect(res?.status()).toBe(404);
  });
});
