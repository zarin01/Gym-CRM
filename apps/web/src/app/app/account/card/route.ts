import { completeCardSetup } from "@gym/db";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { memberContext } from "@/lib/member";
import { paymentProvider } from "@/lib/payments";

/** Back from Stripe's card page: save the card and retry anything owed (the webhook does the same; both are safe). */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  const ctx = await memberContext();
  const provider = paymentProvider();
  let ok = false;
  if (ctx.gym && provider && /^cs_[A-Za-z0-9_]{6,200}$/.test(sessionId)) {
    ok = (await completeCardSetup(provider, ctx.gym.tenantId, sessionId).catch(() => null)) !== null;
  }
  return NextResponse.redirect(`${appUrl()}/app/account?card=${ok ? "saved" : "failed"}`, 303);
}
