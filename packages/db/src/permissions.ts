import type { Role } from "./schema/_shared.ts";

/**
 * App-level permission matrix, used by server actions and to hide UI.
 * Postgres RLS enforces the same rules underneath (schema/*.ts), so a bug
 * here can hide a button wrongly but can't expose another person's data.
 * "Parent" isn't listed: parents are members who can act for the kids in
 * their household, which RLS handles through app_my_person_ids().
 */
export const permissions = {
  "gym.settings": ["owner"],
  "billing.view": ["owner", "admin", "front_desk"],
  "billing.charge": ["owner", "admin", "front_desk"],
  "billing.refund": ["owner", "admin"],
  "billing.manage": ["owner", "admin"],
  "billing.connect": ["owner"],
  "revenue.view": ["owner", "admin"],
  "payroll.manage": ["owner", "admin"],
  "people.view": ["owner", "admin", "front_desk", "coach"],
  "people.edit": ["owner", "admin", "front_desk"],
  "schedule.edit": ["owner", "admin", "front_desk"],
  "attendance.checkin": ["owner", "admin", "front_desk", "coach"],
  "ranks.record": ["owner", "admin", "coach"],
  "ranks.approve": ["owner", "admin"],
  "staff.invite": ["owner", "admin"],
  "member.invite": ["owner", "admin", "front_desk"],
  "roles.manage": ["owner", "admin"],
  "audit.view": ["owner", "admin"],
  "privacy.manage": ["owner", "admin"],
  "self.book": ["owner", "admin", "front_desk", "coach", "member"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

export function can(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = permissions[permission];
  return roles.some((r) => allowed.includes(r));
}

/** Which roles a caller may hand out in an invite. Mirrors the invite RLS policy. */
export function invitableRoles(roles: readonly Role[]): Role[] {
  if (roles.includes("owner")) return ["owner", "admin", "front_desk", "coach", "member"];
  if (roles.includes("admin")) return ["admin", "front_desk", "coach", "member"];
  if (roles.includes("front_desk")) return ["member"];
  return [];
}

export const roleLabels: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  front_desk: "Front desk",
  coach: "Coach",
  member: "Member",
};
