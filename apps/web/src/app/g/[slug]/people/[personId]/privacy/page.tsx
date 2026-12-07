import { eq, schema } from "@gym/db";
import { notFound } from "next/navigation";
import { AuthForm, Field } from "@/components/auth/form";
import { asGym, Forbidden } from "@/lib/tenant-context";
import { erasePersonAction } from "./actions";

export const metadata = { title: "Privacy" };

/** Export or erase one person's data. Owners and admins. */
export default async function PersonPrivacyPage({ params }: { params: Promise<{ slug: string; personId: string }> }) {
  const { slug, personId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(personId)) notFound();
  const person = await asGym(slug, "privacy.manage", async (tx) => {
    const [p] = await tx.select().from(schema.person).where(eq(schema.person.id, personId));
    return p;
  }).catch((e) => {
    if (e instanceof Forbidden) notFound();
    throw e;
  });
  if (!person) notFound();
  const name = `${person.firstName} ${person.lastName}`;

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Privacy: {name}</h1>
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">Export their data</h2>
        <p className="mt-1 text-sm text-zinc-600">A JSON file with everything we hold about them, including medical notes and emergency contacts. Logged in Activity.</p>
        <a href={`/g/${slug}/people/${personId}/export`} className="mt-3 inline-block rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50">Download export</a>
      </section>
      <section className="rounded-2xl border border-brand-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">Erase their data</h2>
        {person.erasedAt ? (
          <p className="mt-1 text-sm text-zinc-600">Erased on {person.erasedAt.toLocaleDateString()}.</p>
        ) : (
          <>
            <p className="mt-1 mb-4 text-sm text-zinc-600">
              Removes their name, contact details, date of birth, medical notes and emergency contacts, unlinks their login, and scrubs those values from the activity log.
              Payment and attendance records stay for your books, with no name attached. This can't be undone.
            </p>
            <AuthForm action={erasePersonAction.bind(null, slug, personId)} submit="Erase permanently">
              <Field label="Type ERASE to confirm" name="confirm" autoComplete="off" required />
            </AuthForm>
          </>
        )}
      </section>
    </div>
  );
}
