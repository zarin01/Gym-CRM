import Link from "next/link";
import { myGyms, roleLabels } from "@gym/db";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { requireUser } from "@/lib/tenant-context";
import { signOut } from "../(auth)/actions";
import { createGymAction } from "./actions";

export const metadata = { title: "Your gyms" };

export default async function GymsPage() {
  const user = await requireUser("/gyms");
  const gyms = await myGyms(user.id);
  return (
    <AuthCard
      title={gyms.length ? "Your gyms" : "Set up your gym"}
      subtitle={`Signed in as ${user.email}`}
      footer={<div className="flex justify-center gap-4"><Link href="/account/security" className="underline">Sign-in and security</Link><form action={signOut}><button className="underline">Sign out</button></form></div>}
    >
      {gyms.length > 0 && (
        <ul className="mb-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {gyms.map((g) => (
            <li key={g.id}>
              <Link href={`/g/${g.slug}`} className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50">
                <span className="font-medium">{g.name}</span>
                <span className="text-xs text-zinc-500">{g.roles.map((r) => roleLabels[r]).join(", ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <details open={gyms.length === 0} className="group">
        <summary className="cursor-pointer list-none text-sm font-medium text-zinc-700 group-open:mb-4">{gyms.length ? "+ Create another gym" : "Create your gym to get started"}</summary>
        <AuthForm action={createGymAction} submit="Create gym">
          <Field label="Gym name" name="name" placeholder="3 Lions Muay Thai" required />
          <Field label="Web address" name="slug" placeholder="3lions" pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" required />
        </AuthForm>
      </details>
      <p className="mt-4 text-xs text-zinc-500">Joining a gym as staff or a member? Use the invite link they sent you.</p>
    </AuthCard>
  );
}
