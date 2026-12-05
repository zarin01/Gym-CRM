/**
 * The caller's IP, read only from a header our host overwrites. Any client can
 * send X-Forwarded-For, so trusting it would let an attacker pick a fresh IP per
 * request and skip rate limits.
 *  - Vercel: x-vercel-forwarded-for (set by Vercel's edge, client value replaced).
 *  - Elsewhere: set CLIENT_IP_HEADER to the header your proxy overwrites.
 *  - Local dev: x-real-ip (e2e tests set CLIENT_IP_HEADER=x-real-ip to simulate callers).
 * Returns null if unknown; limits then fall back to one shared bucket.
 */
export function ipHeaderNames(): string[] {
  if (process.env.CLIENT_IP_HEADER) return [process.env.CLIENT_IP_HEADER.toLowerCase()];
  if (process.env.VERCEL) return ["x-vercel-forwarded-for"];
  if (process.env.NODE_ENV !== "production") return ["x-real-ip"];
  return [];
}

const IP_RE = /^[0-9a-fA-F:.]{2,45}$/;

export function clientIp(h: Headers): string | null {
  for (const name of ipHeaderNames()) {
    const v = h.get(name)?.split(",")[0]?.trim();
    if (v && IP_RE.test(v)) return v;
  }
  return null;
}
