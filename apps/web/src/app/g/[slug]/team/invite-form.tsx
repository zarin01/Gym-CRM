"use client";

import { AuthForm, Field, type FormState } from "@/components/auth/form";
import type { Role } from "@gym/db";

const labels: Record<Role, string> = { owner: "Owner", admin: "Admin", front_desk: "Front desk", coach: "Coach", member: "Member" };

export function InviteForm({ action, roles }: { action: (s: FormState, d: FormData) => Promise<FormState>; roles: Role[] }) {
  return (
    <AuthForm action={action} submit="Create invite link">
      <Field label="Email" name="email" type="email" placeholder="coach@example.com" required />
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-zinc-700">Role</span>
        <select name="role" defaultValue={roles.includes("member") ? "member" : roles[0]} className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
          {roles.map((r) => <option key={r} value={r}>{labels[r]}</option>)}
        </select>
      </label>
    </AuthForm>
  );
}
