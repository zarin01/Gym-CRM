"use server";

import { redirect } from "next/navigation";
import { createGym, GymError, SLUG_RE } from "@gym/db";
import type { FormState } from "@/components/auth/form";
import { requireUser } from "@/lib/tenant-context";

const messages: Record<string, string> = {
  slug_taken: "That web address is taken. Try another.",
  invalid_slug: "Use 3 to 40 lowercase letters, numbers or dashes.",
  invalid_name: "Gym name should be 2 to 80 characters.",
};

export async function createGymAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/gyms");
  const name = String(data.get("name") ?? "").trim();
  const slug = String(data.get("slug") ?? "").trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return { error: messages.invalid_slug };
  try {
    await createGym(user.id, name, slug);
  } catch (e) {
    if (e instanceof GymError) return { error: messages[e.code] ?? "Couldn't create the gym." };
    throw e;
  }
  redirect(`/g/${slug}/setup`);
}
