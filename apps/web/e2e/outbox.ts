import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { outboxDir } from "../playwright.config";

type Saved = { to: string; subject: string; text: string; html: string };

/** Latest email the app "sent" to this address (log transport writes JSON files). */
export async function lastEmailTo(to: string, timeoutMs = 5000): Promise<Saved> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const files = (await readdir(outboxDir).catch(() => [] as string[])).sort().reverse();
    for (const f of files) {
      const e = JSON.parse(await readFile(join(outboxDir, f), "utf8")) as Saved;
      if (e.to === to) return e;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No email to ${to}`);
}
