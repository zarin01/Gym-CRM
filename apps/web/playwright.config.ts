import { randomBytes, randomInt } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// End-to-end tests need a migrated database (see README). Run: pnpm --filter @gym/web e2e
const port = Number(process.env.E2E_PORT ?? 3100);
// Emails are never sent in tests: the log transport saves them here for specs to read.
export const outboxDir = process.env.EMAIL_OUTBOX_DIR ?? join(tmpdir(), "gymcrm-e2e-outbox");

// Rate limits key on the caller's IP. Tests read it from x-real-ip (a header a
// real deployment would never trust from clients) and use a fresh one per run.
const runIp = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
const fieldKeys = process.env.FIELD_ENCRYPTION_KEYS ?? `1:${randomBytes(32).toString("base64")}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    extraHTTPHeaders: { "x-real-ip": runIp },
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    command: `pnpm exec next start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    env: {
      BETTER_AUTH_URL: `http://localhost:${port}`,
      EMAIL_TRANSPORT: "log",
      EMAIL_OUTBOX_DIR: outboxDir,
      CLIENT_IP_HEADER: "x-real-ip",
      FIELD_ENCRYPTION_KEYS: fieldKeys,
      CRON_SECRET: "e2e-cron-secret-0123456789",
    },
  },
});
