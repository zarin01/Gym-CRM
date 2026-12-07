"use server";

import { redirect } from "next/navigation";
import { acceptInvite, GymError } from "@gym/db";
import type { FormState } from "@/components/auth/form";
import { checkLimits, requestIp } from "@/lib/rate-limit";
import { requireUser } from "@/lib/tenant-context";

const messages: Record<string, string> = {
  invite_invalid: "This invite has expired, was already used, or was cancelled. Ask the gym for a new one.",
  invite_email_mismatch: "This invite was sent to a different email. Sign in with that email to accept it.",
};

export async function acceptInviteAction(token: string, _: FormState): Promise<FormState> {
  const user = await requireUser(`/invite/${token}`);
  const blocked = await checkLimits([["inviteAcceptIp", await requestIp()]]);
  if (blocked) return { error: blocked };
  let slug: string;
  try {
    slug = (await acceptInvite(user.id, token)).slug;
  } catch (e) {
    if (e instanceof GymError) return { error: messages[e.code] ?? "Couldn't accept this invite." };
    throw e;
  }
  redirect(`/g/${slug}`);
}
