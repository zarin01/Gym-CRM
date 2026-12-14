import {
  businessTypes,
  can,
  FEATURE_KEYS,
  getGymSettings,
  INVENTORY_CATEGORIES,
  isSetupComplete,
  listDisciplines,
  listPlans,
  listRankTracks,
  TERM_KEYS,
  withContext,
  type Features,
  type Terms,
} from "@gym/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { gymContext } from "@/lib/tenant-context";
import { SectionForm } from "./section-form";

export const metadata = { title: "Settings" };

const featureLabels: Record<keyof Features, [string, string]> = {
  classes: ["Classes", "Schedule, booking and check-in."],
  ranks: ["Ranks", "Belts, armbands or levels, and promotions."],
  benchmarks: ["Benchmarks", "PRs and test results members log."],
  kids: ["Kids and families", "Kids programs; parents book for their kids."],
  sparring: ["Sparring", "Contact classes need a sparring waiver."],
  resourceBooking: ["Resource booking", "Tee times, bays, courts. Not built yet."],
  proShop: ["Pro shop", "Sell items at the desk and in the member app."],
};

const termLabels: Record<keyof Terms, string> = {
  session: "One class",
  sessions: "Classes",
  member: "One member",
  members: "Members",
  coach: "One coach",
  coaches: "Coaches",
  progress: "Progress tab",
  rank: "One rank",
};

const categoryLabels: Record<(typeof INVENTORY_CATEGORIES)[number], string> = {
  gear: "Gear",
  apparel: "Apparel",
  nutrition: "Drinks and supplements",
  rentals: "Rentals",
  equipment: "Home equipment",
};

const planTypeLabels = { recurring: "Recurring", punch_card: "Class pack", drop_in: "Drop-in", private: "Private" } as const;

function Row({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-2.5 sm:grid-cols-[200px_1fr] sm:items-center sm:gap-4">
      <div>
        <span className="font-medium">{label}</span>
        {note && <span className="block text-xs text-zinc-500">{note}</span>}
      </div>
      <div>{children}</div>
    </div>
  );
}

const input = "w-full max-w-sm rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900";

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ setup?: string }> }) {
  const { slug } = await params;
  const { setup } = await searchParams;
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, "gym.settings")) redirect(`/g/${slug}`);
  const { view, tracks, plans, disciplines } = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => ({
    view: await getGymSettings(tx, ctx.tenantId),
    tracks: await listRankTracks(tx, ctx.tenantId),
    plans: await listPlans(tx, ctx.tenantId),
    disciplines: await listDisciplines(tx, ctx.tenantId),
  }));
  const def = businessTypes[view.businessType];
  const { config, settings } = view;
  const inv = settings.inventory ?? { mode: config.features.proShop ? "desk" : "none", categories: [], trackStock: false, lowStockAlerts: false };
  const timezones = Intl.supportedValuesOf("timeZone");

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-zinc-500">{def.label} · only owners can change these. Every change is kept in the activity log.</p>
        </div>
        <Link href={`/g/${slug}/setup`} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">
          {isSetupComplete(settings) ? "Run setup again" : "Run setup"}
        </Link>
      </div>

      {setup === "done" && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Setup saved. Fine-tune anything below.</p>}
      {!isSetupComplete(settings) && setup !== "done" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Setup isn&apos;t finished. <Link href={`/g/${slug}/setup`} className="font-medium underline">Answer a few questions</Link> and we&apos;ll configure the rest.
        </p>
      )}

      <SectionForm slug={slug} section="profile" title="Gym">
        <Row label="Name"><input name="name" defaultValue={view.name} required minLength={2} maxLength={80} className={input} /></Row>
        <Row label="Web address"><span className="font-mono text-xs text-zinc-600">/g/{view.slug}</span></Row>
        <Row label="Time zone">
          <select name="timezone" defaultValue={view.timezone} className={input}>
            {timezones.map((tz) => <option key={tz}>{tz}</option>)}
          </select>
        </Row>
      </SectionForm>

      <SectionForm slug={slug} section="features" title="Features" note={`Defaults come from your gym type (${def.label}). Marked ones are changed for your gym.`}>
        <Row label="Training">{disciplines.length ? disciplines.map((d) => d.name).join(", ") : <span className="text-zinc-500">None yet</span>}</Row>
        {FEATURE_KEYS.filter((k) => k !== "resourceBooking" || config.features.resourceBooking || def.features.resourceBooking).map((k) => (
          <Row key={k} label={featureLabels[k][0]} note={featureLabels[k][1]}>
            <input type="hidden" name={`present.${k}`} value="1" />
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" name={`feature.${k}`} defaultChecked={config.features[k]} className="h-4 w-4 accent-zinc-900" />
              <span>{config.features[k] ? "On" : "Off"}</span>
              {settings.features?.[k] !== undefined && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">changed</span>}
            </label>
          </Row>
        ))}
      </SectionForm>

      <SectionForm slug={slug} section="terms" title="Wording" note="What the app calls things. Leave blank for the default.">
        {TERM_KEYS.map((k) => (
          <Row key={k} label={termLabels[k]}>
            <input name={`term.${k}`} defaultValue={settings.terms?.[k] ?? ""} placeholder={def.terms[k]} maxLength={40} className={input} />
          </Row>
        ))}
      </SectionForm>

      <SectionForm slug={slug} section="inventory" title="Inventory">
        <Row label="Retail">
          <select name="mode" defaultValue={inv.mode} className={input}>
            <option value="none">No retail</option>
            <option value="desk">A few items at the desk</option>
            <option value="shop">Full pro shop</option>
          </select>
        </Row>
        <Row label="What you sell">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {INVENTORY_CATEGORIES.map((c) => (
              <label key={c} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="category" value={c} defaultChecked={inv.categories.includes(c)} className="h-4 w-4 accent-zinc-900" />
                {categoryLabels[c]}
              </label>
            ))}
          </div>
        </Row>
        <Row label="Count stock" note="Take items off the count on each sale.">
          <input type="checkbox" name="trackStock" defaultChecked={inv.trackStock} className="h-4 w-4 accent-zinc-900" />
        </Row>
        <Row label="Low-stock alerts" note="Needs stock counting on.">
          <input type="checkbox" name="lowStockAlerts" defaultChecked={inv.lowStockAlerts} className="h-4 w-4 accent-zinc-900" />
        </Row>
      </SectionForm>

      <SectionForm slug={slug} section="memberApp" title="Member app">
        <Row label="Announcement" note="Pinned on the member Today screen.">
          <textarea name="announcement" defaultValue={settings.announcement ?? ""} maxLength={500} rows={2} className={input} />
        </Row>
        <Row label="Brand colour">
          <input type="color" name="brandColor" defaultValue={settings.brandColor ?? "#18181b"} className="h-8 w-14 cursor-pointer rounded border border-zinc-300" />
        </Row>
      </SectionForm>

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="flex items-baseline gap-3 border-b border-zinc-200 px-5 py-2.5">
          <h2 className="text-sm font-semibold">Rank ladders</h2>
          <p className="text-xs text-zinc-500">Editing ranks and promotion rules is next. Run setup again to add a ladder.</p>
        </header>
        {tracks.length === 0 ? (
          <p className="px-5 py-3 text-sm text-zinc-500">No ladders.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-zinc-100">
              {tracks.map((t) => (
                <tr key={t.id}>
                  <td className="w-56 px-5 py-2.5 font-medium">{t.name}</td>
                  <td className="w-20 py-2.5 text-zinc-500">{t.audience === "kids" ? "Kids" : "Adults"}</td>
                  <td className="py-2.5">
                    <span className="flex flex-wrap items-center gap-1">
                      {t.ranks.map((r) => <span key={r.name} title={r.name} className="h-3 w-6 rounded-sm border border-zinc-300" style={{ backgroundColor: r.color ?? "#d4d4d8" }} />)}
                    </span>
                  </td>
                  <td className="px-5 py-2.5 text-right tabular-nums text-zinc-500">{t.ranks.length} ranks{t.stripes ? ` · ${t.stripes} stripes` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="flex items-baseline gap-3 border-b border-zinc-200 px-5 py-2.5">
          <h2 className="text-sm font-semibold">Membership plans</h2>
          <p className="text-xs text-zinc-500">
            Prices and family pricing are on the <Link href={`/g/${slug}/billing`} className="underline">Billing</Link> page.
          </p>
        </header>
        {plans.length === 0 ? (
          <p className="px-5 py-3 text-sm text-zinc-500">No plans.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-zinc-100">
              {plans.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-2.5 font-medium">{p.name}</td>
                  <td className="py-2.5 text-zinc-500">{planTypeLabels[p.type]}{p.credits ? ` · ${p.credits} classes` : ""}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">${(p.priceCents / 100).toFixed(2)}{p.interval ? ` / ${p.interval}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
