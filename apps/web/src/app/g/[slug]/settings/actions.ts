"use server";

import { businessTypes, FEATURE_KEYS, GymError, getGymSettings, INVENTORY_CATEGORIES, INVENTORY_MODES, TERM_KEYS, updateGymProfile, updateGymSettings } from "@gym/db";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/form";
import { asGym, Forbidden } from "@/lib/tenant-context";

export type SettingsSection = "profile" | "features" | "terms" | "inventory" | "memberApp";

const messages: Record<string, string> = {
  invalid_name: "Gym name should be 2 to 80 characters.",
  invalid_timezone: "Pick a time zone from the list.",
  forbidden: "Only the gym owner can change settings.",
};

const str = (d: FormData, k: string) => String(d.get(k) ?? "").trim();

/**
 * One action for every settings section. Each section reads only its own
 * fields from the form; the patch is then validated by parseGymSettings inside
 * updateGymSettings, so a tampered form can't write anything else.
 * Values equal to the business-type default are stored as "no override" (null),
 * so changing a default in code reaches every gym that never changed it.
 */
export async function saveSettings(slug: string, section: SettingsSection, _: FormState, data: FormData): Promise<FormState> {
  try {
    await asGym(slug, "gym.settings", async (tx, ctx) => {
      if (section === "profile") return updateGymProfile(tx, ctx.tenantId, { name: str(data, "name"), timezone: str(data, "timezone") });
      const { businessType } = await getGymSettings(tx, ctx.tenantId);
      const def = businessTypes[businessType];
      let patch: Record<string, unknown> = {};
      if (section === "features") {
        const features: Record<string, boolean | null> = {};
        for (const k of FEATURE_KEYS) {
          if (!data.has(`present.${k}`)) continue;
          const on = data.get(`feature.${k}`) === "on";
          features[k] = on === def.features[k] ? null : on;
        }
        patch = { features };
      } else if (section === "terms") {
        const terms: Record<string, string | null> = {};
        for (const k of TERM_KEYS) {
          const v = str(data, `term.${k}`);
          terms[k] = !v || v === def.terms[k] ? null : v;
        }
        patch = { terms };
      } else if (section === "inventory") {
        const mode = str(data, "mode");
        patch = {
          inventory: {
            mode: (INVENTORY_MODES as readonly string[]).includes(mode) ? mode : "none",
            categories: data.getAll("category").filter((c) => (INVENTORY_CATEGORIES as readonly string[]).includes(String(c))),
            trackStock: data.get("trackStock") === "on",
            lowStockAlerts: data.get("lowStockAlerts") === "on",
          },
          // The shop follows the inventory answer.
          features: { proShop: mode === "none" ? (def.features.proShop ? false : null) : def.features.proShop ? null : true },
        };
      } else if (section === "memberApp") {
        const announcement = str(data, "announcement");
        const brandColor = str(data, "brandColor");
        patch = { announcement: announcement || null, brandColor: /^#[0-9a-f]{6}$/i.test(brandColor) ? brandColor : null };
      }
      await updateGymSettings(tx, ctx.tenantId, patch);
    });
  } catch (e) {
    if (e instanceof Forbidden) return { error: messages.forbidden };
    if (e instanceof GymError) return { error: messages[e.code] ?? "Couldn't save." };
    throw e;
  }
  revalidatePath(`/g/${slug}`, "layout");
  return { ok: "Saved." };
}
