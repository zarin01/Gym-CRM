// Writes every template with sample data to ./preview/*.html so you can open them in a browser.
//   pnpm --filter @gym/email preview
import { mkdir, writeFile } from "node:fs/promises";
import { inviteEmail, passwordResetEmail, receiptEmail } from "./templates.ts";

const samples = {
  invite: inviteEmail({ gymName: "3 Lions Muay Thai", inviterName: "Jeni Cole", roleLabel: "Coach", url: "https://app.example.com/invite/abc", expiresInDays: 7 }),
  "password-reset": passwordResetEmail({ name: "Sam Rivera", url: "https://app.example.com/reset-password?token=abc", expiresInMinutes: 60 }),
  receipt: receiptEmail({
    gymName: "3 Lions Muay Thai",
    gymAddress: "123 Main St",
    memberName: "Sam Rivera",
    receiptNumber: "R-1042",
    paidAt: new Date(),
    timezone: "America/Los_Angeles",
    currency: "USD",
    lines: [{ description: "Unlimited Adult (Dec)", amountCents: 17900 }, { description: "Hand wraps", amountCents: 1200 }],
    paymentMethod: "Visa ending 4242",
    manageUrl: "https://app.example.com/app/account",
  }),
};

await mkdir("preview", { recursive: true });
for (const [name, r] of Object.entries(samples)) {
  await writeFile(`preview/${name}.html`, r.html);
  await writeFile(`preview/${name}.txt`, `Subject: ${r.subject}\n\n${r.text}`);
}
console.log(`Wrote ${Object.keys(samples).length} previews to packages/email/preview/`);
