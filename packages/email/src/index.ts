// Transactional email. Two transports:
//   log     (default) prints the email and, if EMAIL_OUTBOX_DIR is set, saves it as JSON.
//           Nothing leaves the machine. Used in dev, tests and CI.
//   resend  posts to Resend's REST API (no SDK).
//
// Safety: outside production, the resend transport refuses to run unless
// EMAIL_REDIRECT_TO is set, and then every email goes to that one inbox instead
// of the real recipient. Staging and PR previews can't email real members.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Rendered } from "./templates.ts";

export * from "./templates.ts";

export type Email = Rendered & {
  to: string;
  replyTo?: string;
  /** Shown in Resend's dashboard; letters, numbers, _ and - only. */
  tags?: Record<string, string>;
  /** Same key within 24h = Resend sends once. Use for retries (e.g. receipt:<payment id>). */
  idempotencyKey?: string;
};

export type SendResult = { id: string; transport: "log" | "resend"; to: string; redirectedFrom?: string };

export type EmailConfig = {
  transport: "log" | "resend";
  from: string;
  resendApiKey?: string;
  redirectTo?: string;
  outboxDir?: string;
  production: boolean;
};

export function emailConfig(env: NodeJS.ProcessEnv = process.env): EmailConfig {
  const transport = env.EMAIL_TRANSPORT === "resend" ? "resend" : "log";
  return {
    transport,
    from: env.EMAIL_FROM ?? "Gym CRM <no-reply@localhost>",
    resendApiKey: env.RESEND_API_KEY,
    redirectTo: env.EMAIL_REDIRECT_TO || undefined,
    outboxDir: env.EMAIL_OUTBOX_DIR || undefined,
    production: (env.EMAIL_ENV ?? env.VERCEL_ENV) === "production",
  };
}

export class EmailError extends Error {}

const TAG_RE = /^[A-Za-z0-9_-]{1,256}$/;

export async function sendEmail(email: Email, cfg: EmailConfig = emailConfig(), fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(email.to)) throw new EmailError("invalid recipient");
  for (const [k, v] of Object.entries(email.tags ?? {})) {
    if (!TAG_RE.test(k) || !TAG_RE.test(v)) throw new EmailError(`invalid tag ${k}`);
  }

  if (cfg.transport === "log") return logTransport(email, cfg);

  if (!cfg.resendApiKey) throw new EmailError("RESEND_API_KEY is not set");
  if (!cfg.production && !cfg.redirectTo) {
    throw new EmailError("Refusing to send real email outside production. Set EMAIL_REDIRECT_TO or use EMAIL_TRANSPORT=log.");
  }
  const to = cfg.redirectTo ?? email.to;
  const subject = cfg.redirectTo ? `[to ${email.to}] ${email.subject}` : email.subject;

  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${cfg.resendApiKey}`,
      "content-type": "application/json",
      ...(email.idempotencyKey ? { "idempotency-key": email.idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify({
      from: cfg.from,
      to: [to],
      subject,
      html: email.html,
      text: email.text,
      ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      ...(email.tags ? { tags: Object.entries(email.tags).map(([name, value]) => ({ name, value })) } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // Resend's error body has no secrets; keep it short for logs.
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new EmailError(`Resend ${res.status}: ${detail}`);
  }
  const { id } = (await res.json()) as { id: string };
  return { id, transport: "resend", to, redirectedFrom: cfg.redirectTo ? email.to : undefined };
}

/** Emails the log transport handled in this process, newest last (for tests). */
export const outbox: (Email & { id: string; at: string })[] = [];

async function logTransport(email: Email, cfg: EmailConfig): Promise<SendResult> {
  const id = `log_${crypto.randomUUID()}`;
  const entry = { ...email, id, at: new Date().toISOString() };
  outbox.push(entry);
  if (outbox.length > 100) outbox.shift();
  if (cfg.production) {
    // Never print bodies (reset links) into production logs.
    console.warn(`[email:log] production is using the log transport; not sent. to=${email.to} subject="${email.subject}"`);
  } else if (process.env.NODE_ENV !== "test") {
    console.info(`\n[email:log] not sent (dev mode)\n  to: ${email.to}\n  subject: ${email.subject}\n\n${email.text}\n`);
  }
  if (cfg.outboxDir) {
    await mkdir(cfg.outboxDir, { recursive: true });
    await writeFile(join(cfg.outboxDir, `${Date.now()}-${id}.json`), JSON.stringify(entry, null, 2));
  }
  return { id, transport: "log", to: email.to };
}
