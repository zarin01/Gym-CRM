import { type NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { buildCsp, isCrossSiteWrite, newNonce } from "@/lib/security/csp";

/** Signed webhooks (Stripe, etc.) verify a signature instead of Origin. */
const CSRF_EXEMPT = ["/api/webhooks/"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const ownOrigins = [...new Set([new URL(appUrl()).origin, request.nextUrl.origin])];
  if (isCrossSiteWrite({ method: request.method, headers: request.headers, pathname, ownOrigins }, CSRF_EXEMPT)) {
    return new NextResponse("Cross-site request blocked", { status: 403 });
  }
  if (pathname.startsWith("/api/")) return NextResponse.next();

  const nonce = newNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development", https: appUrl().startsWith("https://") });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
