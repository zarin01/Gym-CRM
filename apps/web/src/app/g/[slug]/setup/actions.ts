"use server";

import { applyGymSetup, GymError, parseSetupAnswers, planSetup } from "@gym/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { asGym, Forbidden } from "@/lib/tenant-context";

const messages: Record<string, string> = {
  invalid: "Something went wrong reading your answers. Reload and try again.",
  pick_discipline: "Pick at least one type of training.",
  bad_price: "Prices should be between $0 and $10,000.",
  forbidden: "Only the gym owner can finish setup.",
};

/**
 * Finishes the setup wizard. The browser sends its answers as JSON; they are
 * re-validated here (parseSetupAnswers), turned into a plan and written in one
 * transaction as the signed-in owner, so RLS and the audit log both apply.
 */
export async function completeSetup(slug: string, answersJson: string): Promise<{ error: string } | undefined> {
  let raw: unknown;
  try {
    raw = JSON.parse(answersJson.slice(0, 20_000));
  } catch {
    return { error: messages.invalid! };
  }
  const parsed = parseSetupAnswers(raw);
  if (!parsed.ok) return { error: messages[parsed.error] ?? messages.invalid! };
  try {
    await asGym(slug, "gym.settings", (tx, ctx) => applyGymSetup(tx, ctx.tenantId, planSetup(parsed.answers)));
  } catch (e) {
    if (e instanceof Forbidden) return { error: messages.forbidden! };
    if (e instanceof GymError) return { error: messages[e.code] ?? "Couldn't save setup." };
    throw e;
  }
  revalidatePath(`/g/${slug}`, "layout");
  redirect(`/g/${slug}/settings?setup=done`);
}
