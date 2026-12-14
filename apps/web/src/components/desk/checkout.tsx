"use client";

// Front-desk checkout, wired to real billing: plans priced by the server
// (family price included), the payer's real card on file, cash, and a
// "save a card" button that opens Stripe's own card page on this screen.
// Card numbers never touch our pages.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition } from "react";
import type { CheckoutCustomer, DeskPerson } from "@gym/db";
import { deskSearchAction } from "@/app/desk/actions";
import {
  type CheckoutData,
  type SaleResult,
  checkoutCardSetupAction,
  checkoutCashInsteadAction,
  checkoutCustomerAction,
  checkoutDataAction,
  checkoutSaleAction,
  checkoutVoidAction,
} from "@/app/desk/checkout-actions";
import { Icon } from "@/components/icon";
import { PersonPhoto } from "@/components/person-photo";

/** Who's buying. Extra fields are accepted for compatibility with the desk roster. */
export type Customer = { id: string; name: string; detail?: string; cardOnFile?: boolean };

type Ctx = { open: (opts?: { customer?: Customer }) => void };
const CheckoutCtx = createContext<Ctx | null>(null);

export function useCheckout() {
  const v = useContext(CheckoutCtx);
  if (!v) throw new Error("useCheckout outside CheckoutProvider");
  return v;
}

export function CheckoutProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ customer?: Customer } | null>(null);
  const open = useCallback((opts?: { customer?: Customer }) => setState(opts ?? {}), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <CheckoutCtx.Provider value={value}>
      {children}
      {state && <CheckoutPanel initial={state.customer ?? null} onClose={() => setState(null)} />}
    </CheckoutCtx.Provider>
  );
}

type Line = { key: string; label: string; detail: string; unitCents: number; quantity: number; planId?: string; needsPerson?: boolean; recurring?: boolean };

function CheckoutPanel({ initial, onClose }: { initial: Customer | null; onClose: () => void }) {
  const [data, setData] = useState<CheckoutData | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(initial);
  const [info, setInfo] = useState<CheckoutCustomer | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<"card" | "cash">("card");
  const [result, setResult] = useState<SaleResult | null>(null);
  const [custom, setCustom] = useState({ description: "", price: "" });
  const [pending, start] = useTransition();

  useEffect(() => {
    checkoutDataAction().then(setData);
  }, []);
  useEffect(() => {
    setInfo(null);
    if (customer) checkoutCustomerAction(customer.id).then(setInfo);
  }, [customer]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const currency = data?.ok ? data.currency : "USD";
  const money = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(c / 100);
  const cardsReady = data?.ok ? data.cardsReady : false;
  const canCard = cardsReady && !!info?.card;
  const payBy = method === "card" && canCard ? "card" : "cash";
  const familyOn = (info?.familyCount ?? 0) + lines.filter((l) => l.recurring).length;

  // Preview what the server will charge. The server recomputes; this only shows it.
  const planPrice = (p: { type: string; priceCents: number; familyPriceCents: number | null }, before: number) =>
    p.type === "recurring" && before > 0 && p.familyPriceCents !== null ? p.familyPriceCents : p.priceCents;
  const total = lines.reduce((s, l) => s + l.unitCents * l.quantity, 0);
  const needsPerson = lines.some((l) => l.needsPerson) && !customer;

  const addPlan = (p: Extract<CheckoutData, { ok: true }>["plans"][number]) => {
    const unit = planPrice(p, p.type === "recurring" ? familyOn : 0);
    setLines((ls) => [...ls, { key: `${p.id}-${ls.length}-${Date.now()}`, label: p.name, detail: unit < p.priceCents ? "Family price" : planDetail(p), unitCents: unit, quantity: 1, planId: p.id, needsPerson: p.type !== "drop_in", recurring: p.type === "recurring" }]);
  };
  const addCustom = () => {
    const cents = Math.round(Number(custom.price.replace(/[$,\s]/g, "")) * 100);
    if (!custom.description.trim() || !Number.isFinite(cents) || cents <= 0) return;
    setLines((ls) => [...ls, { key: `c-${Date.now()}`, label: custom.description.trim(), detail: "Custom item", unitCents: cents, quantity: 1 }]);
    setCustom({ description: "", price: "" });
  };

  const charge = () =>
    start(async () => {
      const r = await checkoutSaleAction({
        personId: customer?.id ?? null,
        method: payBy,
        lines: lines.map((l) => (l.planId ? { planId: l.planId } : { description: l.label, unitCents: l.unitCents, quantity: l.quantity })),
      });
      setResult(r);
    });
  const reset = () => {
    setLines([]);
    setResult(null);
    setCustomer(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Checkout">
      <button className="absolute inset-0 bg-zinc-950/40" onClick={onClose} aria-label="Close checkout" tabIndex={-1} />
      <div className="relative flex h-full w-full max-w-4xl flex-col bg-white shadow-xl md:flex-row">
        {/* What to sell */}
        <section className="flex min-h-0 flex-1 flex-col border-r border-zinc-200">
          <header className="flex h-14 items-center gap-3 border-b border-zinc-200 px-4">
            <h2 className="text-base font-semibold">Checkout</h2>
            {data?.ok && data.demo && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">Demo payments</span>}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!data ? (
              <p className="px-4 py-3 text-sm text-zinc-500">Loading…</p>
            ) : !data.ok ? (
              <p className="px-4 py-3 text-sm text-red-700">{data.error}</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-zinc-100 bg-white">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-zinc-500">Plans and passes</th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-zinc-500">Price</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.plans.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50">
                      <td className="px-4 py-2">
                        <p className="font-medium">{p.name}</p>
                        <p className="text-xs text-zinc-500">
                          {planDetail(p)}
                          {p.familyPriceCents !== null && p.type === "recurring" ? ` · family ${money(p.familyPriceCents)}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{money(p.priceCents)}</td>
                      <td className="w-16 pr-4 text-right">
                        <button type="button" onClick={() => addPlan(p)} disabled={!!result} className="rounded border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-white">
                          Add
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="px-4 py-2" colSpan={3}>
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          addCustom();
                        }}
                      >
                        <input value={custom.description} onChange={(e) => setCustom((c) => ({ ...c, description: e.target.value }))} placeholder="Other item (gloves, water…)" maxLength={120} className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1" />
                        <input value={custom.price} onChange={(e) => setCustom((c) => ({ ...c, price: e.target.value }))} placeholder="$0.00" inputMode="decimal" aria-label="Price" className="w-24 rounded border border-zinc-300 px-2 py-1 tabular-nums" />
                        <button disabled={!!result} className="rounded border border-zinc-300 px-2 py-1 text-xs font-medium">Add</button>
                      </form>
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* The sale */}
        <aside className="flex w-full flex-col md:w-[360px]">
          <header className="flex h-14 items-center justify-between border-b border-zinc-200 px-4">
            <h3 className="text-sm font-semibold">{result?.ok ? "Paid" : "Sale"}</h3>
            <button type="button" onClick={onClose} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Close">
              <Icon name="x" className="h-5 w-5" />
            </button>
          </header>

          {result?.ok ? (
            <div className="flex flex-1 flex-col px-4 py-6 text-sm">
              <p className="flex items-center gap-2 text-base font-semibold text-emerald-700">
                <Icon name="check" className="h-5 w-5" /> {money(result.totalCents)} paid
              </p>
              <p className="mt-1 text-zinc-600">
                Receipt #{result.number} · {result.paidWith}
                {customer ? ` · ${customer.name}` : ""}
              </p>
              <p className="mt-1 text-xs text-zinc-500">It shows in the member app under Receipts.</p>
              <div className="mt-auto flex gap-2">
                <button type="button" onClick={reset} className="flex-1 rounded-md border border-zinc-300 py-2 font-medium hover:bg-zinc-50">New sale</button>
                <button type="button" onClick={onClose} className="flex-1 rounded-md bg-zinc-900 py-2 font-medium text-white">Done</button>
              </div>
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                <CustomerPicker value={customer} onChange={(c) => setCustomer(c)} disabled={!!result} />
                {customer && (
                  <div className="mt-2 rounded border border-zinc-200 px-3 py-2 text-xs text-zinc-600">
                    {!info ? (
                      "Checking card…"
                    ) : (
                      <>
                        {info.payerId !== info.personId && <p>Billed to {info.payerName} (household)</p>}
                        <p className="flex items-center justify-between gap-2">
                          <span>{info.card ? `Card on file: ${cap(info.card.brand)} ${info.card.last4}` : "No card on file"}</span>
                          {cardsReady && <CardButton personId={customer.id} hasCard={!!info.card} />}
                        </p>
                        {info.pastDueCents > 0 && <p className="text-red-700">Owes {money(info.pastDueCents)} from autopay</p>}
                      </>
                    )}
                  </div>
                )}

                <ul className="mt-3 divide-y divide-zinc-100 text-sm">
                  {lines.length === 0 && <li className="py-8 text-center text-zinc-400">Add a plan, pass or item.</li>}
                  {lines.map((l) => (
                    <li key={l.key} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{l.label}</p>
                        <p className="text-xs text-zinc-500">{l.detail}</p>
                      </div>
                      <span className="tabular-nums">{money(l.unitCents * l.quantity)}</span>
                      {!result && (
                        <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-1 text-zinc-400 hover:text-zinc-900" aria-label={`Remove ${l.label}`}>
                          <Icon name="x" className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-zinc-200 px-4 py-3">
                <div className="flex justify-between text-base font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums">{money(total)}</span>
                </div>
                {result && !result.ok ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-red-700">{result.error}</p>
                    {result.invoiceId && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => start(async () => setResult(await checkoutCashInsteadAction(result.invoiceId!)))}
                          className="flex-1 rounded-md bg-zinc-900 py-2 text-sm font-medium text-white"
                        >
                          Take cash
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() =>
                            start(async () => {
                              const r = await checkoutVoidAction(result.invoiceId!);
                              if (r.ok) reset();
                              else setResult({ ok: false, error: r.error ?? "Couldn't void.", invoiceId: result.invoiceId });
                            })
                          }
                          className="flex-1 rounded-md border border-zinc-300 py-2 text-sm font-medium"
                        >
                          Void sale
                        </button>
                      </div>
                    )}
                    {!result.invoiceId && (
                      <button type="button" onClick={() => setResult(null)} className="w-full rounded-md border border-zinc-300 py-2 text-sm font-medium">
                        Back
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <fieldset className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <legend className="sr-only">Payment method</legend>
                      <MethodButton label="Card on file" sub={!cardsReady ? "Not set up" : info?.card ? `${cap(info.card.brand)} ${info.card.last4}` : "None"} active={payBy === "card"} disabled={!canCard} onClick={() => setMethod("card")} />
                      <MethodButton label="Cash" sub="Drawer" active={payBy === "cash"} onClick={() => setMethod("cash")} />
                    </fieldset>
                    {needsPerson && <p className="mt-2 text-xs text-red-700">Pick who this is for. Memberships and class packs need a person.</p>}
                    <button
                      type="button"
                      onClick={charge}
                      disabled={pending || lines.length === 0 || needsPerson || total <= 0}
                      className="mt-3 w-full rounded-md bg-zinc-900 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40"
                    >
                      {pending ? "Charging…" : payBy === "card" ? `Charge ${money(total)}` : `Take ${money(total)} cash`}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function planDetail(p: { type: string; interval: string | null; credits: number | null }) {
  if (p.type === "recurring") return `Membership · every ${p.interval ?? "month"}`;
  if (p.type === "punch_card") return `${p.credits ?? ""} class pack`;
  if (p.type === "drop_in") return "Drop-in";
  return "Private session";
}

function MethodButton({ label, sub, active, disabled, onClick }: { label: string; sub: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`rounded-md border px-3 py-2 text-left ${active ? "border-zinc-900 bg-zinc-50" : "border-zinc-200"} disabled:opacity-40`}
    >
      <span className="block font-medium">{label}</span>
      <span className="block text-xs text-zinc-500">{sub}</span>
    </button>
  );
}

function CardButton({ personId, hasCard }: { personId: string; hasCard: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await checkoutCardSetupAction(personId);
            if (r.ok) window.location.assign(r.url);
            else setErr(r.error);
          })
        }
        className="shrink-0 font-medium text-zinc-900 underline"
      >
        {pending ? "Opening…" : hasCard ? "Replace card" : "Add card"}
      </button>
      {err && <span className="text-red-700">{err}</span>}
    </>
  );
}

function CustomerPicker({ value, onChange, disabled }: { value: Customer | null; onChange: (c: Customer | null) => void; disabled: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<DeskPerson[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => deskSearchAction(q).then(setResults), 200);
    return () => clearTimeout(t);
  }, [q]);

  if (value) {
    return (
      <div className="flex items-center gap-2.5">
        <PersonPhoto id={value.id} name={value.name} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.name}</p>
          {value.detail && <p className="truncate text-xs text-zinc-500">{value.detail}</p>}
        </div>
        {!disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-xs font-medium text-zinc-500 hover:text-zinc-900">
            Change
          </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <label className="flex items-center gap-2 rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm">
        <Icon name="search" className="h-4 w-4 text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Who's this for? Name or phone" className="w-full outline-none" aria-label="Find a person" />
      </label>
      {results.length > 0 && (
        <ul className="mt-1 max-h-56 divide-y divide-zinc-100 overflow-y-auto border border-zinc-200 text-sm">
          {results.map((p) => {
            const name = `${p.firstName} ${p.lastName}`;
            return (
              <li key={p.id}>
                <button type="button" onClick={() => onChange({ id: p.id, name, detail: p.membership ?? p.stage })} className="flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left hover:bg-zinc-50">
                  <PersonPhoto id={p.id} name={name} url={p.photoUrl} size={28} />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="text-xs text-zinc-500">{p.membership ?? p.stage}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1 text-xs text-zinc-500">Leave empty for a walk-in (cash, items and drop-ins only).</p>
    </div>
  );
}
