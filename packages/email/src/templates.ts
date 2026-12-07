// Email templates as plain functions: subject + HTML + text. No template engine,
// no React Email. Every value is HTML-escaped; links are only ever ones we built.

export type Rendered = { subject: string; html: string; text: string };

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** Only http(s) links make it into a button. */
function safeUrl(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("unsafe link");
  return u.toString();
}

function layout(opts: { preheader: string; gymName?: string; body: string; footer: string }): string {
  const brand = esc(opts.gymName ?? "Gym CRM");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${brand}</title></head>
<body style="margin:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;border:1px solid #e4e4e7">
<tr><td style="padding:24px 28px 0;font-weight:700;font-size:15px;color:#b91c1c">${brand}</td></tr>
<tr><td style="padding:12px 28px 28px;font-size:15px;line-height:1.6">${opts.body}</td></tr>
</table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#71717a">${opts.footer}</p>
</td></tr></table></body></html>`;
}

function button(label: string, url: string): string {
  return `<p style="margin:24px 0"><a href="${esc(safeUrl(url))}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${esc(label)}</a></p>
<p style="font-size:12px;color:#71717a;word-break:break-all">Or paste this link into your browser:<br>${esc(safeUrl(url))}</p>`;
}

// ---------------------------------------------------------------------------

export type InviteData = { gymName: string; inviterName?: string; roleLabel: string; url: string; expiresInDays: number };

export function inviteEmail(d: InviteData): Rendered {
  const who = d.inviterName ? `${d.inviterName} invited you` : "You've been invited";
  const role = d.roleLabel.toLowerCase();
  const article = /^[aeiou]/.test(role) ? "an" : "a";
  return {
    subject: `Join ${d.gymName} on Gym CRM`,
    html: layout({
      preheader: `${who} to join ${d.gymName} as ${article} ${role}.`,
      gymName: d.gymName,
      body: `<h1 style="font-size:20px;margin:0 0 8px">${esc(who)} to ${esc(d.gymName)}</h1>
<p style="margin:0">You'll join as ${article} <strong>${esc(role)}</strong>. Use the same email address this was sent to when you sign up or sign in.</p>
${button("Accept invite", d.url)}
<p style="margin:0;font-size:13px;color:#52525b">This link works once and expires in ${d.expiresInDays} days.</p>`,
      footer: "If you weren't expecting this, you can ignore it. Nothing happens unless you accept.",
    }),
    text: `${who} to ${d.gymName} as ${article} ${role}.

Accept the invite: ${safeUrl(d.url)}

Use the same email address this was sent to. The link works once and expires in ${d.expiresInDays} days.
If you weren't expecting this, you can ignore it.`,
  };
}

export type PasswordResetData = { name?: string; url: string; expiresInMinutes: number };

export function passwordResetEmail(d: PasswordResetData): Rendered {
  const hi = d.name ? `Hi ${d.name.split(" ")[0]},` : "Hi,";
  return {
    subject: "Reset your Gym CRM password",
    html: layout({
      preheader: "Use this link to choose a new password.",
      body: `<p style="margin:0 0 8px">${esc(hi)}</p>
<p style="margin:0">Someone asked to reset the password for your Gym CRM account. If that was you, choose a new one below.</p>
${button("Choose a new password", d.url)}
<p style="margin:0;font-size:13px;color:#52525b">The link expires in ${d.expiresInMinutes} minutes and works once. Resetting signs you out everywhere else.</p>`,
      footer: "Didn't ask for this? Ignore this email and your password stays the same.",
    }),
    text: `${hi}

Someone asked to reset the password for your Gym CRM account. If that was you, choose a new one here:
${safeUrl(d.url)}

The link expires in ${d.expiresInMinutes} minutes and works once. Didn't ask for this? Ignore this email.`,
  };
}

export type ReceiptLine = { description: string; amountCents: number };
export type ReceiptData = {
  gymName: string;
  gymAddress?: string;
  memberName: string;
  receiptNumber: string;
  paidAt: Date;
  timezone: string;
  currency: string;
  lines: ReceiptLine[];
  taxCents?: number;
  paymentMethod?: string; // e.g. "Visa ending 4242"
  manageUrl?: string;
};

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export function receiptEmail(d: ReceiptData): Rendered {
  const money = (c: number) => formatMoney(c, d.currency);
  const subtotal = d.lines.reduce((n, l) => n + l.amountCents, 0);
  const total = subtotal + (d.taxCents ?? 0);
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: d.timezone }).format(d.paidAt);
  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:6px 0;${bold ? "font-weight:700" : ""}">${esc(label)}</td><td align="right" style="padding:6px 0;${bold ? "font-weight:700" : ""}">${esc(value)}</td></tr>`;
  const rows = [
    ...d.lines.map((l) => row(l.description, money(l.amountCents))),
    ...(d.taxCents ? [row("Tax", money(d.taxCents))] : []),
    row("Total paid", money(total), true),
  ].join("");
  return {
    subject: `Receipt from ${d.gymName}: ${money(total)}`,
    html: layout({
      preheader: `${money(total)} paid on ${date}. Receipt ${d.receiptNumber}.`,
      gymName: d.gymName,
      body: `<h1 style="font-size:20px;margin:0 0 4px">Thanks, ${esc(d.memberName.split(" ")[0]!)}</h1>
<p style="margin:0;color:#52525b">Receipt ${esc(d.receiptNumber)} · ${esc(date)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border-top:1px solid #e4e4e7;font-size:14px">${rows}</table>
${d.paymentMethod ? `<p style="margin:0;font-size:13px;color:#52525b">Paid with ${esc(d.paymentMethod)}.</p>` : ""}
${d.manageUrl ? button("View billing", d.manageUrl) : ""}`,
      footer: `${esc(d.gymName)}${d.gymAddress ? ` · ${esc(d.gymAddress)}` : ""}. Keep this email for your records.`,
    }),
    text: [
      `Receipt from ${d.gymName}`,
      `Receipt ${d.receiptNumber} · ${date}`,
      "",
      ...d.lines.map((l) => `${l.description}: ${money(l.amountCents)}`),
      ...(d.taxCents ? [`Tax: ${money(d.taxCents)}`] : []),
      `Total paid: ${money(total)}`,
      ...(d.paymentMethod ? ["", `Paid with ${d.paymentMethod}.`] : []),
      ...(d.manageUrl ? ["", `View billing: ${safeUrl(d.manageUrl)}`] : []),
    ].join("\n"),
  };
}
