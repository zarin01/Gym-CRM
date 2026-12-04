import Link from "next/link";
import { Icon } from "@/components/icon";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className = "" }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A KPI tile. Every number links to the people behind it. */
export function Stat({ label, value, sub, href, tone = "default" }: { label: string; value: string; sub?: React.ReactNode; href: string; tone?: "default" | "warn" | "good" }) {
  const ring = tone === "warn" ? "hover:border-brand-500" : "hover:border-zinc-400";
  return (
    <Link href={href} className={`group rounded-xl border border-zinc-200 bg-white p-4 transition ${ring}`}>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums ${tone === "warn" ? "text-brand-600" : ""}`}>{value}</p>
      <div className="mt-1 flex items-center justify-between text-xs text-zinc-500">
        <span>{sub}</span>
        <Icon name="chevron" className="h-4 w-4 opacity-0 transition group-hover:opacity-100" />
      </div>
    </Link>
  );
}

const badgeTones = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-brand-50 text-brand-700 ring-brand-600/20",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  zinc: "bg-zinc-100 text-zinc-600 ring-zinc-500/20",
} as const;

export function Badge({ tone = "zinc", children }: { tone?: keyof typeof badgeTones; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${badgeTones[tone]}`}>{children}</span>;
}

export function Button({ children, variant = "secondary", href }: { children: React.ReactNode; variant?: "primary" | "secondary"; href?: string }) {
  const cls = variant === "primary"
    ? "bg-zinc-900 text-white hover:bg-zinc-700"
    : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50";
  const c = `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${cls}`;
  return href ? <Link href={href} className={c}>{children}</Link> : <button type="button" className={c}>{children}</button>;
}

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-100 text-xs uppercase tracking-wide text-zinc-500">
            {head.map((h) => <th key={h} className="px-5 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">{children}</tbody>
      </table>
    </div>
  );
}

export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
