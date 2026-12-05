import Script from "next/script";
import { headers } from "next/headers";

/**
 * Honeypot plus (when configured) a Cloudflare Turnstile widget. Turnstile adds
 * a hidden `cf-turnstile-response` input to the surrounding form; the server
 * checks it in lib/bot.ts. Server component: reads the CSP nonce for the script.
 */
export async function BotFields({ action }: { action: "sign_in" | "sign_up" | "password_reset" }) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="company_website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {siteKey && (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" nonce={nonce} />
          <div className="cf-turnstile" data-sitekey={siteKey} data-action={action} data-size="flexible" data-appearance="interaction-only" />
        </>
      )}
    </>
  );
}
