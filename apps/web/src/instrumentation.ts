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
