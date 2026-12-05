import { exportPerson } from "@gym/db";
import { asGym, Forbidden } from "@/lib/tenant-context";
import { jsonDownload } from "@/lib/download";

const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Data export for one person (subject access request). Owners and admins. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string; personId: string }> }) {
  const { slug, personId } = await params;
  if (!UUID_RE.test(personId)) return new Response("Not found", { status: 404 });
  try {
    const data = await asGym(slug, "privacy.manage", (tx) => exportPerson(tx, personId));
    if (!data) return new Response("Not found", { status: 404 });
    return jsonDownload(data, `${slug}-person-${personId}.json`);
  } catch (e) {
    if (e instanceof Forbidden) return new Response("Not found", { status: 404 });
    throw e;
  }
}
