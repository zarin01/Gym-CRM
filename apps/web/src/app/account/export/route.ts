import { exportPerson, myGyms, myPersonIds, withContext } from "@gym/db";
import { jsonDownload } from "@/lib/download";
import { getSession } from "@/lib/tenant-context";

/** "Download my data": the login plus what every gym holds about you (and kids in your household you're linked to as yourself). */
export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Sign in first", { status: 401 });
  const { user } = session;
  const gyms = [];
  for (const gym of await myGyms(user.id)) {
    const people = await withContext({ tenantId: gym.id, userId: user.id }, async (tx) => {
      const out = [];
      for (const id of await myPersonIds(tx)) out.push(await exportPerson(tx, id));
      return out;
    });
    gyms.push({ gym: gym.name, roles: gym.roles, records: people });
  }
  return jsonDownload(
    {
      format: "gym-crm.my-data.v1",
      exportedAt: new Date().toISOString(),
      login: { name: user.name, email: user.email, createdAt: user.createdAt, twoFactorEnabled: (user as { twoFactorEnabled?: boolean }).twoFactorEnabled ?? false },
      gyms,
    },
    "my-gym-crm-data.json",
  );
}
