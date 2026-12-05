import type { Schedule } from "@gym/api";
import { MAX_SCHEDULE_DAYS, currentTenantTimezone, listSchedule, withContext } from "@gym/db";
import { ApiFail, handler, json, requireApiGym, requireApiUser } from "@/lib/api/v1";

const DAY = 86_400_000;

function parseDate(v: string | null, fallback: Date): Date {
  if (v === null || v === "") return fallback;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ApiFail("bad_request", "from and to must be ISO 8601 dates.");
  return d;
}

/** GET /api/v1/gyms/:slug/schedule?from=&to= (default: now to 7 days ahead; max 31 days). */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const user = await requireApiUser(req);
  const { slug } = await ctx.params;
  const { tenantId } = await requireApiGym(user, slug);

  const q = new URL(req.url).searchParams;
  const from = parseDate(q.get("from"), new Date());
  const to = parseDate(q.get("to"), new Date(from.getTime() + 7 * DAY));
  if (to <= from) throw new ApiFail("bad_request", "to must be after from.");
  if (to.getTime() - from.getTime() > MAX_SCHEDULE_DAYS * DAY) throw new ApiFail("bad_request", `Ask for ${MAX_SCHEDULE_DAYS} days or fewer.`);

  const { rows, timezone } = await withContext({ tenantId, userId: user.id }, async (tx) => ({
    rows: await listSchedule(tx, from, to),
    timezone: (await currentTenantTimezone(tx)) ?? "UTC",
  }));
  return json<Schedule>({
    gym: { slug, timezone },
    from: from.toISOString(),
    to: to.toISOString(),
    sessions: rows.map((r) => ({ ...r, startsAt: r.startsAt.toISOString() })),
  });
});
