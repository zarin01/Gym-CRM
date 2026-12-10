"use client";

import { gymConfig, INVENTORY_CATEGORIES, type InventoryCategory, type InventoryMode } from "@gym/db/business-types";
import {
  COACH_TERMS,
  planSetup,
  rankSystems,
  SETUP_DISCIPLINE_KEYS,
  SETUP_PLAN_TYPES,
  setupDisciplines,
  setupPlanDefaults,
  type RankSystemKey,
  type SetupAnswers,
  type SetupDisciplineKey,
  type SetupPlanType,
} from "@gym/db/setup";
import { useId, useMemo, useState, useTransition } from "react";
import { completeSetup } from "./actions";

const STEPS = ["Training", "Ranking", "Members", "Inventory", "Plans", "Review"] as const;

const disciplineNotes: Record<SetupDisciplineKey, string> = {
  strength: "Group training, barbell, conditioning. Tracks PRs.",
  mma: "Striking, wrestling and grappling under one program.",
  bjj: "Gi / no-gi. Belts and stripes.",
  boxing: "Fitness boxing, technique, fight team.",
  kickboxing: "Kickboxing / K-1 style. Belts optional.",
  muay_thai: "Thai boxing. Armbands (Prajied).",
};

const inventoryModes: { key: InventoryMode; label: string; note: string }[] = [
  { key: "none", label: "No retail", note: "Memberships only. Hides the shop." },
  { key: "desk", label: "A few items at the desk", note: "Wraps, drinks, a few shirts." },
  { key: "shop", label: "Full pro shop", note: "Sizes, colours, lots of products." },
];

const categoryLabels: Record<InventoryCategory, string> = {
  gear: "Gloves, wraps, shin guards, gis",
  apparel: "Apparel and merch",
  nutrition: "Drinks, supplements, snacks",
  rentals: "Rentals (gloves, lockers, towels)",
  equipment: "Home equipment",
};

const planLabels: Record<SetupPlanType, string> = {
  recurring: "Monthly unlimited",
  punch_card: "Class pack (10)",
  drop_in: "Drop-in",
  private: "Private lesson",
};

export function SetupWizard({ slug, gymName, initial, rerun }: { slug: string; gymName: string; initial: SetupAnswers; rerun: boolean }) {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<SetupAnswers>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<SetupAnswers>) => setA((cur) => ({ ...cur, ...patch }));
  const plan = useMemo(() => (a.disciplines.length ? planSetup(a) : null), [a]);
  const picked = SETUP_DISCIPLINE_KEYS.filter((k) => a.disciplines.includes(k));
  const canNext = step !== 0 || a.disciplines.length > 0;

  const toggleDiscipline = (k: SetupDisciplineKey) =>
    set({ disciplines: a.disciplines.includes(k) ? a.disciplines.filter((d) => d !== k) : [...a.disciplines, k] });

  const finish = () =>
    start(async () => {
      setError(null);
      const res = await completeSetup(slug, JSON.stringify(a));
      if (res?.error) setError(res.error);
    });

  return (
    <div className="grid gap-6 md:grid-cols-[180px_1fr]">
      <aside>
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{rerun ? "Run setup again" : "Set up"} · {gymName}</p>
        <ol className="mt-3 space-y-0.5 text-sm">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                disabled={i > 0 && a.disciplines.length === 0}
                onClick={() => setStep(i)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left disabled:opacity-40 ${i === step ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
              >
                <span className={`w-4 text-xs tabular-nums ${i === step ? "text-zinc-300" : "text-zinc-400"}`}>{i < step ? "✓" : i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="border-b border-zinc-200 px-5 py-3">
          <h1 className="text-base font-semibold">{title(step)}</h1>
          <p className="text-sm text-zinc-500">{subtitle(step)}</p>
        </header>

        <div className="min-h-[320px]">
          {step === 0 && (
            <ul className="divide-y divide-zinc-100">
              {SETUP_DISCIPLINE_KEYS.map((k) => (
                <li key={k}>
                  <label className="flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-zinc-50">
                    <input type="checkbox" checked={a.disciplines.includes(k)} onChange={() => toggleDiscipline(k)} className="h-4 w-4 accent-zinc-900" />
                    <span className="w-48 text-sm font-medium">{setupDisciplines[k].label}</span>
                    <span className="text-sm text-zinc-500">{disciplineNotes[k]}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          {step === 1 && (
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr><th className="px-5 py-2 font-medium">Training</th><th className="px-5 py-2 font-medium">Progress system</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {picked.map((k) => {
                  const d = setupDisciplines[k];
                  if (k === "strength") {
                    return (
                      <tr key={k}>
                        <td className="px-5 py-3 align-top font-medium">{d.label}</td>
                        <td className="px-5 py-3">
                          <Segmented
                            value={a.benchmarks ? "yes" : "no"}
                            options={[["yes", "PRs + benchmark tests"], ["no", "Attendance only"]]}
                            onChange={(v) => set({ benchmarks: v === "yes" })}
                          />
                          <p className="mt-1.5 text-xs text-zinc-500">Starts with back squat, deadlift, bench, 2k row, max pull-ups.</p>
                        </td>
                      </tr>
                    );
                  }
                  const cur = a.ranks[k] ?? d.rankSystems[0]!;
                  return (
                    <tr key={k}>
                      <td className="px-5 py-3 align-top font-medium">{d.label}</td>
                      <td className="px-5 py-3">
                        <Segmented
                          value={cur}
                          options={d.rankSystems.map((r) => [r, r === "none" ? "No ranks" : rankSystems[r].label] as [RankSystemKey, string])}
                          onChange={(v) => set({ ranks: { ...a.ranks, [k]: v } })}
                        />
                        {cur !== "none" && <Ladder ranks={rankSystems[cur].adult} note={rankSystems[cur].description} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {step === 2 && (
            <dl className="divide-y divide-zinc-100 text-sm">
              <Row label="Kids classes" note="Adds kids programs (and kids ladders) for each martial art. Parents book for their kids.">
                <Segmented value={a.kids ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => set({ kids: v === "yes" })} />
              </Row>
              <Row label="Sparring / contact" note="Marks contact classes and asks for a sparring waiver before booking.">
                <Segmented value={a.sparring ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => set({ sparring: v === "yes" })} />
              </Row>
              <Row label="Your staff are called" note="Used across the member app and schedule.">
                <Segmented value={a.coachTerm} options={COACH_TERMS.map((t) => [t, t] as [string, string])} onChange={(v) => set({ coachTerm: v })} />
              </Row>
            </dl>
          )}

          {step === 3 && (
            <dl className="divide-y divide-zinc-100 text-sm">
              <Row label="Do you sell anything?">
                <div className="space-y-1">
                  {inventoryModes.map((m) => (
                    <label key={m.key} className="flex cursor-pointer items-baseline gap-2">
                      <input type="radio" name="inv-mode" checked={a.inventory.mode === m.key} onChange={() => set({ inventory: { ...a.inventory, mode: m.key } })} className="accent-zinc-900" />
                      <span className="font-medium">{m.label}</span>
                      <span className="text-zinc-500">{m.note}</span>
                    </label>
                  ))}
                </div>
              </Row>
              {a.inventory.mode !== "none" && (
                <>
                  <Row label="What you sell">
                    <div className="grid gap-1 sm:grid-cols-2">
                      {INVENTORY_CATEGORIES.map((c) => (
                        <label key={c} className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-zinc-900"
                            checked={a.inventory.categories.includes(c)}
                            onChange={() =>
                              set({ inventory: { ...a.inventory, categories: a.inventory.categories.includes(c) ? a.inventory.categories.filter((x) => x !== c) : [...a.inventory.categories, c] } })
                            }
                          />
                          {categoryLabels[c]}
                        </label>
                      ))}
                    </div>
                  </Row>
                  <Row label="Count stock" note="Takes items off the shelf count on each sale.">
                    <Segmented value={a.inventory.trackStock ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => set({ inventory: { ...a.inventory, trackStock: v === "yes", lowStockAlerts: v === "yes" && a.inventory.lowStockAlerts } })} />
                  </Row>
                  {a.inventory.trackStock && (
                    <Row label="Low-stock alerts" note="Flags items at or under their reorder point.">
                      <Segmented value={a.inventory.lowStockAlerts ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => set({ inventory: { ...a.inventory, lowStockAlerts: v === "yes" } })} />
                    </Row>
                  )}
                </>
              )}
            </dl>
          )}

          {step === 4 && (
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr><th className="w-10 px-5 py-2" /><th className="px-2 py-2 font-medium">Plan</th><th className="px-5 py-2 font-medium">Starting price</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {SETUP_PLAN_TYPES.map((t) => {
                  const p = a.plans.find((x) => x.type === t);
                  return (
                    <tr key={t}>
                      <td className="px-5 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={planLabels[t]}
                          className="h-4 w-4 accent-zinc-900"
                          checked={!!p}
                          onChange={() => set({ plans: p ? a.plans.filter((x) => x.type !== t) : [...a.plans, { type: t, priceCents: setupPlanDefaults[t].priceCents }] })}
                        />
                      </td>
                      <td className="px-2 py-2.5"><span className="font-medium">{planLabels[t]}</span> <span className="text-zinc-500">· {setupPlanDefaults[t].name}</span></td>
                      <td className="px-5 py-2.5">
                        <span className="inline-flex items-center rounded border border-zinc-300 focus-within:border-zinc-900">
                          <span className="pl-2 text-zinc-500">$</span>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            step={1}
                            disabled={!p}
                            value={p ? p.priceCents / 100 : setupPlanDefaults[t].priceCents / 100}
                            onChange={(e) => {
                              const cents = Math.round(Math.max(0, Math.min(10000, Number(e.target.value) || 0)) * 100);
                              set({ plans: a.plans.map((x) => (x.type === t ? { ...x, priceCents: cents } : x)) });
                            }}
                            className="w-20 bg-transparent px-1.5 py-1 tabular-nums outline-none disabled:text-zinc-400"
                          />
                        </span>
                        {t === "recurring" && <span className="ml-2 text-zinc-500">/ month</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {step === 5 && plan && (
            <dl className="divide-y divide-zinc-100 text-sm">
              <Row label="Gym type">{plan.businessType === "fitness" ? "Strength & conditioning" : "Martial arts"} · {plan.disciplines.map((d) => d.name).join(", ")}</Row>
              <Row label="Programs">{plan.programs.map((p) => p.name).join(", ")}</Row>
              <Row label="Rank ladders">
                {plan.rankTracks.length === 0 ? (
                  <span className="text-zinc-500">None</span>
                ) : (
                  <ul className="space-y-1.5">
                    {plan.rankTracks.map((t) => (
                      <li key={t.program} className="flex items-center gap-3">
                        <span className="w-44 shrink-0">{t.name}</span>
                        <Swatches ranks={t.ranks} />
                      </li>
                    ))}
                  </ul>
                )}
              </Row>
              <Row label="Benchmarks">{plan.benchmarks.length ? plan.benchmarks.map((b) => b.name).join(", ") : <span className="text-zinc-500">None</span>}</Row>
              <Row label="Pro shop">
                {a.inventory.mode === "none" ? <span className="text-zinc-500">Off</span> : `${inventoryModes.find((m) => m.key === a.inventory.mode)!.label}${a.inventory.trackStock ? ", counting stock" : ""}${a.inventory.lowStockAlerts ? ", low-stock alerts" : ""}`}
              </Row>
              <Row label="Plans">
                {plan.plans.length ? plan.plans.map((p) => `${p.name} $${(p.priceCents / 100).toFixed(0)}`).join(" · ") : <span className="text-zinc-500">None yet</span>}
              </Row>
              <Row label="Wording">{gymConfig(plan.businessType, plan.settings).terms.coaches}, {gymConfig(plan.businessType, plan.settings).terms.rank.toLowerCase()}s</Row>
              {rerun && <Row label="Note"><span className="text-zinc-500">Anything you already have is kept. Setup only adds what&apos;s missing and updates your settings.</span></Row>}
            </dl>
          )}
        </div>

        <footer className="flex items-center gap-3 border-t border-zinc-200 px-5 py-3">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <span className="ml-auto" />
          {step > 0 && (
            <button type="button" onClick={() => setStep(step - 1)} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">
              Back
            </button>
          )}
          {step < STEPS.length - 1 ? (
            <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40">
              Continue
            </button>
          ) : (
            <button type="button" disabled={pending || !plan} onClick={finish} className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40">
              {pending ? "Saving…" : "Finish setup"}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}

function title(step: number) {
  return ["What do you teach?", "How do members progress?", "Members and classes", "Inventory", "Membership plans", "Review"][step];
}
function subtitle(step: number) {
  return [
    "Pick everything you run. Larger gyms usually pick several.",
    "Each art gets its own ladder. You can rename ranks and colours later.",
    "Turns features on or off for your members and staff.",
    "Sets up the pro shop and stock tracking.",
    "Starter plans you can edit any time. Nothing is charged yet.",
    "Here's what we'll set up. You can change all of it in Settings.",
  ][step];
}

function Row({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt>
        <span className="font-medium">{label}</span>
        {note && <span className="mt-0.5 block text-xs text-zinc-500">{note}</span>}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-zinc-300 text-sm">
      {options.map(([k, label]) => (
        <label
          key={k}
          className={`cursor-pointer border-r border-zinc-300 px-3 py-1 last:border-r-0 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 ${value === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}
        >
          <input type="radio" name={name} value={k} checked={value === k} onChange={() => onChange(k)} className="sr-only" />
          {label}
        </label>
      ))}
    </div>
  );
}

function Swatches({ ranks }: { ranks: { name: string; color: string; stripes?: number }[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {ranks.map((r) => (
        <span key={r.name} title={r.name} className="h-3 w-6 rounded-sm border border-zinc-300" style={{ backgroundColor: r.color }} />
      ))}
    </span>
  );
}

function Ladder({ ranks, note }: { ranks: { name: string; color: string; stripes?: number }[]; note: string }) {
  return (
    <div className="mt-2">
      <Swatches ranks={ranks} />
      <p className="mt-1 text-xs text-zinc-500">
        {ranks.map((r) => r.name).join(" · ")}
        {ranks.some((r) => r.stripes) ? " (with stripes)" : ""}. {note}
      </p>
    </div>
  );
}
