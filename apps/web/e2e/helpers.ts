import { expect, type Page } from "@playwright/test";
import { totp } from "./totp";

/** On the "owners need 2FA" page: turn it on and return the authenticator secret. */
export async function setUpTwoFactor(page: Page, password: string): Promise<string> {
  await expect(page).toHaveURL(/\/account\/security\?required=1/);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.replace(/\s/g, "");
  await page.getByLabel("Code").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByTestId("backup-codes")).toBeVisible();
  return secret;
}

export async function signIn(page: Page, email: string, password: string, secret?: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (secret) {
    await expect(page).toHaveURL(/\/sign-in\/two-factor/);
    await page.getByLabel("Code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
  }
}
