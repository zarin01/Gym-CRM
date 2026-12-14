import { completeCardSetup } from "@gym/db";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { deskContext } from "@/lib/desk";
import { paymentProvider } from "@/lib/payments";

/** Back from Stripe's card page at the desk: save the card (the webhook does too; both are safe). */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  const ctx = await deskContext();
  const provider = paymentProvider();
  let ok = false;
  if (ctx.state === "ok" && provider && /^cs_[A-Za-z0-9_]{6,200}$/.test(sessionId)) {
    ok = (await completeCardSetup(provider, ctx.gym.tenantId, sessionId).catch(() => null)) !== null;
  }
  return NextResponse.redirect(`${appUrl()}/desk?card=${ok ? "saved" : "failed"}`, 303);
}
