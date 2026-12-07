import type { Me } from "@gym/api";
import { myGyms } from "@gym/db";
import { handler, json, requireApiUser } from "@/lib/api/v1";

export const GET = handler(async (req) => {
  const user = await requireApiUser(req);
  const gyms = await myGyms(user.id);
  return json<Me>({ user, gyms: gyms.map((g) => ({ id: g.id, name: g.name, slug: g.slug, roles: g.roles })) });
});
