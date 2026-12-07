import { defineConfig } from "drizzle-kit";

// Migrations run as the owner role. The app itself connects as gymcrm_app (see .env.example).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dbCredentials: { url: process.env.DATABASE_OWNER_URL ?? "" },
  entities: { roles: { provider: "", exclude: ["gymcrm_app", "gymcrm_owner"] } },
});
