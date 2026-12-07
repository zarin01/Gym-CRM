import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// End-to-end tests need a migrated database (see README). Run: pnpm --filter @gym/web e2e
const port = Number(process.env.E2E_PORT ?? 3100);
// Emails are never sent in tests: the log transport saves them here for specs to read.
export const outboxDir = process.env.EMAIL_OUTBOX_DIR ?? join(tmpdir(), "gymcrm-e2e-outbox");

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    command: `pnpm exec next start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    env: { BETTER_AUTH_URL: `http://localhost:${port}`, EMAIL_TRANSPORT: "log", EMAIL_OUTBOX_DIR: outboxDir },
  },
});
