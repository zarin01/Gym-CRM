import { armbands } from "@/mock/data";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 ${className}`}>{children}</section>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 mt-6 px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">{children}</h2>;
}

export function Ring({ value, max, size = 120, stroke = 10, children }: { value: number; max: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, value / max);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-zinc-200 dark:stroke-zinc-800" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="stroke-brand-500 transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export function Armband({ index, stripes = 0, className = "" }: { index: number; stripes?: number; className?: string }) {
  const a = armbands[index] ?? armbands[0]!;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-black/10 ${className}`} style={{ background: a.color, color: a.text }}>
      {a.name}
      {stripes > 0 && (
        <span className="flex gap-0.5">
          {Array.from({ length: stripes }, (_, i) => <span key={i} className="h-3 w-1 rounded-sm" style={{ background: a.text, opacity: 0.8 }} />)}
        </span>
      )}
    </span>
  );
}
