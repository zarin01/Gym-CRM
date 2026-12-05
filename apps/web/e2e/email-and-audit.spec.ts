import { expect, test } from "@playwright/test";
import { lastEmailTo } from "./outbox";

const run = Date.now().toString(36);
const owner = { name: "Rita Reset", email: `rita-${run}@example.com`, password: "first-long-password" };
const slug = `audit-${run}`;

test.describe.serial("emails and activity log", () => {
  test("owner signs up, creates a gym and sends an invite email", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full name").fill(owner.name);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Gym name").fill("Audit Muay Thai");
    await page.getByLabel("Web address").fill(slug);
    await page.getByRole("button", { name: "Create gym" }).click();
    await expect(page).toHaveURL(new RegExp(`/g/${slug}$`));

    const invitee = `kid-parent-${run}@example.com`;
    await page.goto(`/g/${slug}/team`);
    await page.getByLabel("Email").fill(invitee);
    await page.getByLabel("Role").selectOption("member");
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByText(`Invite emailed to ${invitee}.`)).toBeVisible();
    const link = await page.getByTestId("invite-link").inputValue();

    const mail = await lastEmailTo(invitee);
    expect(mail.subject).toBe("Join Audit Muay Thai on Gym CRM");
    expect(mail.text).toContain(link);
    expect(mail.text).toContain("Rita Reset invited you");
  });

  test("the activity log shows the invite and who sent it", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/gyms$/);
    await page.goto(`/g/${slug}/activity`);
    await expect(page.getByText("Added Invite")).toBeVisible();
    await expect(page.getByText("invite.emailed")).toBeVisible();
    await expect(page.getByRole("cell", { name: owner.name }).first()).toBeVisible();
    // The gym creation itself was logged too.
    await expect(page.getByText("Added Gym settings")).toBeVisible();
  });

  test("forgot password: email link sets a new password, old one stops working", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await expect(page.getByText(/reset link is on its way/)).toBeVisible();

    const mail = await lastEmailTo(owner.email);
    expect(mail.subject).toBe("Reset your Gym CRM password");
    const url = /https?:\/\/\S+\/reset-password\?token=\S+/.exec(mail.text)?.[0];
    expect(url).toBeTruthy();

    await page.goto(new URL(url!).pathname + new URL(url!).search);
    await page.getByLabel("New password").fill("brand-new-password");
    await page.getByLabel("Confirm password").fill("brand-new-password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page).toHaveURL(/\/sign-in\?reset=1/);
    await expect(page.getByText("Password updated.")).toBeVisible();

    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();

    await page.getByLabel("Email").fill(owner.email); // React resets the form after a failed submit
    await page.getByLabel("Password").fill("brand-new-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/gyms$/);

    // The link works once.
    await page.goto(new URL(url!).pathname + new URL(url!).search);
    await page.getByLabel("New password").fill("another-new-password");
    await page.getByLabel("Confirm password").fill("another-new-password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByText(/invalid or has expired/)).toBeVisible();
  });

  test("unknown emails get the same answer and no email", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(`nobody-${run}@example.com`);
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await expect(page.getByText(/reset link is on its way/)).toBeVisible();
    await expect(lastEmailTo(`nobody-${run}@example.com`, 1000)).rejects.toThrow();
  });
});
