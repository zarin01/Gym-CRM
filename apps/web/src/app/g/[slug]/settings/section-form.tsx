"use client";

import { useActionState } from "react";
import type { FormState } from "@/components/auth/form";
import { saveSettings, type SettingsSection } from "./actions";

/** A settings section: its own form, its own Save, inline saved/error state. */
export function SectionForm({ slug, section, title, note, children }: { slug: string; section: SettingsSection; title: string; note?: string; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings.bind(null, slug, section), undefined);
  return (
    <form action={action} id={section} className="rounded-md border border-zinc-200 bg-white">
      <header className="flex items-baseline gap-3 border-b border-zinc-200 px-5 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <p className="text-xs text-zinc-500">{note}</p>}
      </header>
      <div className="divide-y divide-zinc-100 text-sm">{children}</div>
      <footer className="flex items-center gap-3 border-t border-zinc-200 px-5 py-2.5">
        {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && !pending && <p className="text-sm text-emerald-700">{state.ok}</p>}
        <button disabled={pending} className="ml-auto rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
      </footer>
    </form>
  );
}
