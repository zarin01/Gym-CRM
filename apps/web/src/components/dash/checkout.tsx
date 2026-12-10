"use client";

// Front-desk checkout: one button from anywhere in the dashboard opens it.
// Sell shop items and passes (day pass, free trial, punch cards, memberships)
// to a member or a walk-in, then charge the card on file, a card reader or cash.
// Mockup state for now; the sale shape mirrors what a sale/sale_item table will hold.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/icon";
import { inventory as seedInventory, people, type QuickSale, quickSales, retailTaxRate } from "@/mock/data";

type Product = (typeof seedInventory)[number];
type Line = { key: string; name: string; unit: number; qty: number; taxable: boolean; kind: "product" | QuickSale["kind"]; sku?: string; needsPerson: boolean };
export type Customer = { id: string; name: string; detail: string; cardOnFile: boolean } | { id: "walk-in"; name: string; detail: string; cardOnFile: false };
type Method = "card_on_file" | "reader" | "cash";
export type Sale = { id: string; at: Date; customer: string; lines: Line[]; total: number; method: Method };

type OpenOpts = { tab?: "passes" | "shop"; add?: string; personId?: string; customer?: Customer };
type Ctx = {
  open: (opts?: OpenOpts) => void;
  stock: Record<string, number>;
  sales: Sale[];
};
const CheckoutCtx = createContext<Ctx | null>(null);

export function useCheckout() {
  const v = useContext(CheckoutCtx);
  if (!v) throw new Error("useCheckout outside CheckoutProvider");
  return v;
}

export function CheckoutProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<null | { tab: "passes" | "shop"; add?: string; personId?: string; customer?: Customer }>(null);
  const [stock, setStock] = useState<Record<string, number>>(() => Object.fromEntries(seedInventory.map((p) => [p.sku, p.onHand])));
  const [sales, setSales] = useState<Sale[]>([]);
  const open = useCallback((opts?: OpenOpts) => setState({ tab: opts?.tab ?? "passes", add: opts?.add, personId: opts?.personId, customer: opts?.customer }), []);

  // "C" opens checkout from anywhere, unless you're typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const value = useMemo(() => ({ open, stock, sales }), [open, stock, sales]);
  return (
    <CheckoutCtx.Provider value={value}>
      {children}
      {state && (
        <CheckoutPanel
          initialTab={state.tab}
          initialAdd={state.add}
          initialPerson={state.personId}
          initialCustomer={state.customer}
          stock={stock}
          onClose={() => setState(null)}
          onSold={(sale) => {
            setSales((s) => [sale, ...s]);
            setStock((st) => {
              const next = { ...st };
              for (const l of sale.lines) if (l.sku) next[l.sku] = (next[l.sku] ?? 0) - l.qty;
              return next;
            });
          }}
        />
      )}
    </CheckoutCtx.Provider>
  );
}

/** The big header button. */
export function CheckoutButton() {
  const { open } = useCheckout();
  return (
    <button onClick={() => open()} className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-700">
      <Icon name="bag" className="h-4 w-4" /> Checkout
      <kbd className="hidden rounded bg-white/15 px-1.5 text-[10px] font-medium sm:block">C</kbd>
    </button>
  );
}

/** Quick-sale tiles for the dashboard home. */
export function QuickSaleTiles() {
  const { open } = useCheckout();
  const tiles: { label: string; sub: string; icon: IconName; onClick: () => void; primary?: boolean }[] = [
    { label: "Checkout", sub: "Sell anything", icon: "bag", onClick: () => open(), primary: true },
    { label: "Day pass", sub: "$25 drop-in", icon: "ticket", onClick: () => open({ add: "qs-drop" }) },
    { label: "Free trial", sub: "Book a first class", icon: "sparkle", onClick: () => open({ add: "qs-trial" }) },
    { label: "Punch card", sub: "5 or 10 classes", icon: "card", onClick: () => open({ add: "qs-p10" }) },
    { label: "Shop", sub: "Gloves, wraps, tees", icon: "tag", onClick: () => open({ tab: "shop" }) },
  ];
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {tiles.map((t) => (
        <button
          key={t.label}
          onClick={t.onClick}
          className={`flex items-center gap-3 rounded-xl p-4 text-left transition ${t.primary ? "bg-zinc-900 text-white hover:bg-zinc-800" : "border border-zinc-200 bg-white hover:border-zinc-400"}`}
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${t.primary ? "bg-white/10" : "bg-zinc-100"}`}><Icon name={t.icon} className="h-5 w-5" /></span>
          <span>
            <span className="block text-sm font-semibold">{t.label}</span>
            <span className={`block text-xs ${t.primary ? "text-white/60" : "text-zinc-500"}`}>{t.sub}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

const passIcon: Record<QuickSale["kind"], IconName> = { drop_in: "ticket", trial: "sparkle", punch_card: "card", membership: "users", private: "user" };

function lineFromPass(q: QuickSale): Line {
  return { key: q.id, name: q.name, unit: q.price, qty: 1, taxable: false, kind: q.kind, needsPerson: q.needsPerson };
}
function lineFromProduct(p: Product): Line {
  return { key: p.sku, name: p.name, unit: p.price, qty: 1, taxable: true, kind: "product", sku: p.sku, needsPerson: false };
}

/** Mock rule: members whose card isn't failing have one on file. */
export function customerFor(id: string): Customer | null {
  const p = people.find((x) => x.id === id);
  if (!p) return null;
  return { id: p.id, name: p.name, detail: p.plan === "—" ? p.stage : p.plan, cardOnFile: p.stage === "member" && p.status !== "failed_payment" };
}

function CheckoutPanel({
  initialTab,
  initialAdd,
  initialPerson,
  initialCustomer,
  stock,
  onClose,
  onSold,
}: { initialTab: "passes" | "shop"; initialAdd?: string; initialPerson?: string; initialCustomer?: Customer; stock: Record<string, number>; onClose: () => void; onSold: (s: Sale) => void }) {
  const [tab, setTab] = useState(initialTab);
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>(() => {
    const pass = quickSales.find((x) => x.id === initialAdd);
    const prod = seedInventory.find((x) => x.sku === initialAdd);
    return pass ? [lineFromPass(pass)] : prod ? [lineFromProduct(prod)] : [];
  });
  const [customer, setCustomer] = useState<Customer | null>(() => initialCustomer ?? (initialPerson ? customerFor(initialPerson) : null));
  const [method, setMethod] = useState<Method>(() => ((initialCustomer ?? (initialPerson ? customerFor(initialPerson) : null))?.cardOnFile ? "card_on_file" : "reader"));
  const [stage, setStage] = useState<"cart" | "charging" | "done">("cart");
  const [done, setDone] = useState<Sale | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickCustomer = (c: Customer | null) => {
    setCustomer(c);
    setMethod(c?.cardOnFile ? "card_on_file" : "reader");
  };
  const add = (l: Line) =>
    setLines((ls) => {
      const found = ls.find((x) => x.key === l.key);
      if (found) return ls.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x));
      return [...ls, l];
    });
  const setQty = (key: string, qty: number) => setLines((ls) => (qty <= 0 ? ls.filter((x) => x.key !== key) : ls.map((x) => (x.key === key ? { ...x, qty } : x))));

  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const tax = Math.round(lines.filter((l) => l.taxable).reduce((s, l) => s + l.unit * l.qty, 0) * retailTaxRate * 100) / 100;
  const total = subtotal + tax;
  const needsPerson = lines.some((l) => l.needsPerson);
  const missingPerson = needsPerson && (!customer || customer.id === "walk-in");
  const effectiveMethod: Method = method === "card_on_file" && !customer?.cardOnFile ? "reader" : method;
  const overStock = lines.some((l) => l.sku && l.qty > (stock[l.sku] ?? 0));
  const canCharge = lines.length > 0 && !missingPerson && !overStock && stage === "cart";
  const trialOnly = lines.length > 0 && total === 0;

  const charge = () => {
    setStage("charging");
    // Stand-in for the payment call (Stripe Terminal / saved card / cash drawer).
    setTimeout(() => {
      const sale: Sale = { id: `S-${Date.now().toString(36).toUpperCase()}`, at: new Date(), customer: customer?.name ?? "Walk-in", lines, total, method: effectiveMethod };
      onSold(sale);
      setDone(sale);
      setStage("done");
    }, 900);
  };

  const ql = q.trim().toLowerCase();
  const passes = quickSales.filter((p) => !ql || p.name.toLowerCase().includes(ql));
  const products = seedInventory.filter((p) => !ql || p.name.toLowerCase().includes(ql) || p.sku.toLowerCase().includes(ql));

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Checkout">
      <button className="animate-fade absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Close checkout" tabIndex={-1} />
      <div className="animate-slide relative flex h-full w-full max-w-5xl flex-col bg-zinc-50 shadow-2xl md:flex-row">
        {/* Catalogue */}
        <section className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-3 border-b border-zinc-200 bg-white px-5 py-4">
            <h2 className="text-lg font-bold">Checkout</h2>
            <div className="ml-2 flex rounded-lg bg-zinc-100 p-1 text-sm font-semibold">
              {(["passes", "shop"] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-md px-3 py-1.5 ${tab === t ? "bg-white shadow-sm" : "text-zinc-500"}`}>
                  {t === "passes" ? "Passes & plans" : "Shop"}
                </button>
              ))}
            </div>
            <label className="ml-auto flex w-56 items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 text-sm">
              <Icon name="search" className="h-4 w-4 text-zinc-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-full bg-transparent outline-none" aria-label="Search products and passes" />
            </label>
            <button onClick={onClose} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 md:hidden" aria-label="Close"><Icon name="x" className="h-5 w-5" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {tab === "passes" ? (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {passes.map((p) => (
                  <button key={p.id} onClick={() => add(lineFromPass(p))} className="flex flex-col rounded-xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-900 active:scale-[.98]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100"><Icon name={passIcon[p.kind]} className="h-5 w-5" /></span>
                    <span className="mt-3 font-semibold">{p.name}</span>
                    <span className="text-xs text-zinc-500">{p.detail}</span>
                    <span className="mt-3 text-lg font-bold">{p.price === 0 ? "Free" : usd(p.price)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {products.map((p) => {
                  const left = stock[p.sku] ?? 0;
                  const inCart = lines.find((l) => l.key === p.sku)?.qty ?? 0;
                  const out = left - inCart <= 0;
                  return (
                    <button key={p.sku} disabled={out} onClick={() => add(lineFromProduct(p))} className="flex flex-col rounded-xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-900 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50">
                      <span className="flex h-16 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400"><Icon name="bag" className="h-7 w-7" /></span>
                      <span className="mt-3 font-semibold leading-tight">{p.name}</span>
                      <span className="font-mono text-[11px] text-zinc-400">{p.sku}</span>
                      <span className="mt-2 flex items-center justify-between">
                        <span className="text-lg font-bold">{usd(p.price)}</span>
                        <span className={`text-xs font-semibold ${left <= p.reorder ? "text-brand-600" : "text-zinc-500"}`}>{left <= 0 ? "Out of stock" : `${left} left`}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Cart */}
        <aside className="flex w-full flex-col border-l border-zinc-200 bg-white md:w-[380px]">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
            <h3 className="font-bold">{stage === "done" ? "Paid" : "Sale"}</h3>
            <button onClick={onClose} className="hidden rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 md:block" aria-label="Close"><Icon name="x" className="h-5 w-5" /></button>
          </div>

          {stage === "done" && done ? (
            <Receipt sale={done} onNew={() => { setLines([]); pickCustomer(null); setDone(null); setStage("cart"); }} onClose={onClose} />
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <CustomerPicker value={customer} onChange={pickCustomer} required={needsPerson} />

                <ul className="mt-4 divide-y divide-zinc-100">
                  {lines.length === 0 && <li className="py-10 text-center text-sm text-zinc-400">Tap a pass or product to add it.</li>}
                  {lines.map((l) => (
                    <li key={l.key} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{l.name}</p>
                        <p className="text-xs text-zinc-500">{l.unit === 0 ? "Free" : usd(l.unit)}{l.sku && l.qty > (stock[l.sku] ?? 0) ? <span className="ml-1 font-semibold text-brand-600">only {stock[l.sku] ?? 0} in stock</span> : null}</p>
                      </div>
                      <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5">
                        <button onClick={() => setQty(l.key, l.qty - 1)} className="rounded-md p-1.5 hover:bg-white" aria-label={`One less ${l.name}`}><Icon name="minus" className="h-3.5 w-3.5" /></button>
                        <span className="w-6 text-center text-sm font-semibold tabular-nums">{l.qty}</span>
                        <button onClick={() => setQty(l.key, l.qty + 1)} className="rounded-md p-1.5 hover:bg-white" aria-label={`One more ${l.name}`}><Icon name="plus" className="h-3.5 w-3.5" /></button>
                      </div>
                      <span className="w-16 text-right text-sm font-semibold tabular-nums">{usd(l.unit * l.qty)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-zinc-200 px-5 py-4">
                <dl className="space-y-1 text-sm">
                  <div className="flex justify-between text-zinc-500"><dt>Subtotal</dt><dd className="tabular-nums">{usd(subtotal)}</dd></div>
                  {tax > 0 && <div className="flex justify-between text-zinc-500"><dt>Sales tax (shop items)</dt><dd className="tabular-nums">{usd(tax)}</dd></div>}
                  <div className="flex justify-between pt-1 text-lg font-bold"><dt>Total</dt><dd className="tabular-nums">{usd(total)}</dd></div>
                </dl>

                {!trialOnly && (
                  <fieldset className="mt-4 grid grid-cols-3 gap-2"><legend className="sr-only">Payment method</legend>
                    <MethodButton icon="card" label="Card on file" sub={customer?.cardOnFile ? "Visa 4242" : "None"} active={effectiveMethod === "card_on_file"} disabled={!customer?.cardOnFile} onClick={() => setMethod("card_on_file")} />
                    <MethodButton icon="qr" label="Tap / insert" sub="Card reader" active={effectiveMethod === "reader"} onClick={() => setMethod("reader")} />
                    <MethodButton icon="cash" label="Cash" sub="Drawer" active={effectiveMethod === "cash"} onClick={() => setMethod("cash")} />
                  </fieldset>
                )}

                {missingPerson && <p className="mt-3 text-xs font-semibold text-brand-600">Pick who this is for. Trials, punch cards and memberships need a person.</p>}
                <button
                  onClick={charge}
                  disabled={!canCharge}
                  className="mt-4 w-full rounded-xl bg-brand-600 py-4 text-lg font-bold text-white transition hover:bg-brand-700 active:scale-[.99] disabled:bg-zinc-200 disabled:text-zinc-400"
                >
                  {stage === "charging" ? "Charging…" : trialOnly ? "Start free trial" : lines.length ? `Charge ${usd(total)}` : "Charge"}
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function MethodButton({ icon, label, sub, active, disabled, onClick }: { icon: IconName; label: string; sub: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button aria-pressed={active} disabled={disabled} onClick={onClick} className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center transition disabled:opacity-40 ${active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:border-zinc-400"}`}>
      <Icon name={icon} className="h-5 w-5" />
      <span className="text-xs font-semibold leading-tight">{label}</span>
      <span className={`text-[10px] ${active ? "text-white/60" : "text-zinc-400"}`}>{sub}</span>
    </button>
  );
}

function CustomerPicker({ value, onChange, required }: { value: Customer | null; onChange: (c: Customer | null) => void; required: boolean }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-zinc-100 p-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white">{value.id === "walk-in" ? "W" : value.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{value.name}</p>
          <p className="truncate text-xs text-zinc-500">{value.detail}</p>
        </div>
        <button onClick={() => onChange(null)} className="text-xs font-semibold text-zinc-500 hover:text-zinc-900">Change</button>
      </div>
    );
  }
  const ql = q.trim().toLowerCase();
  const matches = ql ? people.filter((p) => p.name.toLowerCase().includes(ql) || p.phone.replace(/\D/g, "").includes(ql.replace(/\D/g, "") || "#")).slice(0, 5) : [];
  return (
    <div>
      <label className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${required ? "border-brand-500" : "border-zinc-200"}`}>
        <Icon name="user" className="h-4 w-4 text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find member by name or phone" className="w-full bg-transparent outline-none" aria-label="Find member" />
      </label>
      {matches.length > 0 && (
        <ul className="mt-1 overflow-hidden rounded-xl border border-zinc-200">
          {matches.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => onChange(customerFor(p.id))}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-zinc-50"
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-zinc-500">{p.plan === "—" ? p.stage : p.plan}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) onChange({ id: `new-${Date.now()}`, name: newName.trim(), detail: "New person · added at the desk", cardOnFile: false });
          }}
        >
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name" className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-900" aria-label="New person's name" />
          <button className="rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white">Add</button>
        </form>
      ) : (
        <div className="mt-2 flex gap-2 text-xs font-semibold">
          <button onClick={() => onChange({ id: "walk-in", name: "Walk-in", detail: "No profile", cardOnFile: false })} className="rounded-lg bg-zinc-100 px-3 py-1.5 hover:bg-zinc-200">Walk-in</button>
          <button onClick={() => setAdding(true)} className="rounded-lg bg-zinc-100 px-3 py-1.5 hover:bg-zinc-200">+ New person</button>
        </div>
      )}
    </div>
  );
}

const methodLabel: Record<Method, string> = { card_on_file: "Card on file", reader: "Card reader", cash: "Cash" };

function Receipt({ sale, onNew, onClose }: { sale: Sale; onNew: () => void; onClose: () => void }) {
  const trial = sale.lines.some((l) => l.kind === "trial");
  return (
    <div className="flex flex-1 flex-col px-5 py-6">
      <div className="animate-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white"><Icon name="check" className="h-8 w-8" /></div>
      <p className="mt-4 text-center text-2xl font-bold">{sale.total === 0 ? "All set" : usd(sale.total)}</p>
      <p className="text-center text-sm text-zinc-500">{sale.customer} · {sale.total === 0 ? "no charge" : methodLabel[sale.method]}</p>
      <ul className="mt-6 space-y-1 rounded-xl bg-zinc-50 p-4 text-sm">
        {sale.lines.map((l) => (
          <li key={l.key} className="flex justify-between"><span>{l.qty > 1 ? `${l.qty} × ` : ""}{l.name}</span><span className="tabular-nums text-zinc-500">{usd(l.unit * l.qty)}</span></li>
        ))}
      </ul>
      {trial && <p className="mt-3 rounded-xl bg-sky-50 p-3 text-xs text-sky-800">Trial started. Next: book their first class from the schedule, and the trial follow-up texts kick in.</p>}
      <div className="mt-auto grid grid-cols-2 gap-2 pt-6">
        <button className="rounded-xl border border-zinc-200 py-3 text-sm font-semibold hover:bg-zinc-50">Email receipt</button>
        <button onClick={onNew} className="rounded-xl bg-zinc-900 py-3 text-sm font-semibold text-white hover:bg-zinc-700">New sale</button>
      </div>
      <button onClick={onClose} className="mt-2 py-2 text-sm text-zinc-500">Done</button>
    </div>
  );
}
