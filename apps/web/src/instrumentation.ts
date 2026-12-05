import type { Instrumentation } from "next";
import { reportError } from "@/lib/observability/sentry";

/** Every uncaught server error (pages, server actions, route handlers, proxy) goes to Sentry. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const e = error instanceof Error ? error : new Error(String(error));
  await reportError({
    platform: "node",
    type: e.name,
    message: e.message,
    stack: e.stack,
    route: context.routePath,
    method: request.method,
    digest: (e as { digest?: string }).digest,
    tags: { routeType: context.routeType, ...(context.renderSource ? { renderSource: context.renderSource } : {}) },
  });
};

/** Fail loudly at startup (in the logs) if a required secret is missing or malformed. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { parseKeyring } = await import("@gym/db");
  try {
    parseKeyring(process.env.FIELD_ENCRYPTION_KEYS);
  } catch (e) {
    console.error(`[config] ${(e as Error).message}. Medical notes, emergency contacts and emails will fail until it's set.`);
  }
  if (!process.env.CRON_SECRET) console.error("[config] CRON_SECRET is not set: background jobs only run right after requests, and retries won't run.");
}
