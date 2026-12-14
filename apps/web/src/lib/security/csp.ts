/**
 * Content Security Policy, built per request with a fresh nonce.
 * Scripts only run if they carry the nonce (Next adds it to its own scripts),
 * or were loaded by one that does ('strict-dynamic'). Injected markup can't
 * run script, can't be framed, and forms can only post back to us.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; https: boolean }): string {
  const turnstile = "https://challenges.cloudflare.com";
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", turnstile, ...(opts.dev ? ["'unsafe-eval'"] : [])],
    // Inline style attributes are used for chart widths and the like. Styles
    // can't run code, so this is a deliberate, low-risk trade.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(opts.dev ? ["ws:"] : [])],
    "frame-src": [turnstile],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    // Stripe's hosted onboarding and card pages: we redirect there after a form post.
    "form-action": ["'self'", "https://connect.stripe.com", "https://checkout.stripe.com"],
    "frame-ancestors": ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (opts.https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF guard for state-changing requests: the browser's Origin (or
 * Sec-Fetch-Site) must say the request came from our own pages. Server
 * actions get the same check from Next; this covers route handlers too.
 * Paths in `exempt` (signed webhooks) authenticate another way.
 */
export function isCrossSiteWrite(req: { method: string; headers: Headers; pathname: string; ownOrigins: string[] }, exempt: string[] = []): boolean {
  if (SAFE_METHODS.has(req.method)) return false;
  if (exempt.some((p) => req.pathname.startsWith(p))) return false;
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") return !req.ownOrigins.includes(origin);
  const site = req.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  // No Origin and no Fetch Metadata: not a browser, so it can't be riding a
  // signed-in user's cookies. Let it through to the route's own auth.
  return false;
}
