"use server";

import { GymError, payerFor, sql, startCardSetup } from "@gym/db";
import { appUrl } from "@/lib/app-url";
import { asMember } from "@/lib/member";
import { paymentProvider } from "@/lib/payments";

/**
 * Open Stripe's card page for the signed-in member. Only the person who pays
 * (the household's billing adult, or a member paying for themselves) can
 * change the card; the server checks that here, not the browser.
 */
export async function memberCardSetupAction(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const provider = paymentProvider();
  if (!provider) return { ok: false, error: "Card payments aren't set up at this gym yet." };
  try {
    const { tenantId, payer } = await asMember(async (tx, ctx) => {
      const [me] = await tx.execute<{ id: string }>(sql`select id from person where user_id = app_user() and erased_at is null limit 1`);
      if (!me) throw new GymError("not_found");
      const payer = await payerFor(tx, me.id);
      if (payer !== me.id) throw new GymError("not_payer");
      return { tenantId: ctx.gym.tenantId, payer };
    });
    const url = await startCardSetup(provider, tenantId, payer, {
      successUrl: `${appUrl()}/app/account/card?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${appUrl()}/app/account`,
    });
    return { ok: true, url };
  } catch (e) {
    if (e instanceof GymError) {
      return {
        ok: false,
        error: e.code === "not_payer" ? "The adult who pays for your family manages the card." : e.code === "payments_not_ready" ? "Card payments aren't set up at this gym yet." : "Couldn't open the card page. Try again.",
      };
    }
    throw e;
  }
}
