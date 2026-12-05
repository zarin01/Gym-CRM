"use server";

import { erasePerson } from "@gym/db";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/form";
import { asGym } from "@/lib/tenant-context";

export async function erasePersonAction(slug: string, personId: string, _: FormState, data: FormData): Promise<FormState> {
  if (String(data.get("confirm") ?? "").trim() !== "ERASE") return { error: 'Type ERASE to confirm.' };
  await asGym(slug, "privacy.manage", (tx) => erasePerson(tx, personId));
  revalidatePath(`/g/${slug}/people/${personId}/privacy`);
  return { ok: "Erased. Their payment and attendance history stays, with no name or contact details attached." };
}
