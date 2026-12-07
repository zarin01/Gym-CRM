/**
 * Public base URL for links (auth callbacks, invite and reset emails).
 * Set APP_URL/BETTER_AUTH_URL for staging and production. PR previews have
 * neither, so they fall back to the deployment's own Vercel URL.
 */
export function appUrl(): string {
  const url = process.env.APP_URL ?? process.env.BETTER_AUTH_URL;
  if (url) return url.replace(/\/+$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
