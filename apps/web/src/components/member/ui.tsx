"use client";

import { useEffect } from "react";
import { Icon } from "@/components/icon";

/** Soft, borderless surface. The member app's only container style. */
export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[1.75rem] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,.04),0_6px_24px_-12px_rgba(0,0,0,.12)] dark:bg-zinc-900 dark:shadow-none ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-baseline justify-between px-1">
      <h2 className="text-lg font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function Ring({ value, max, size = 120, stroke = 10, children }: { value: number; max: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, value / max);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-zinc-100 dark:stroke-zinc-800" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="stroke-brand-500 transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** Belt / armband pill: colour, name and stripes. */
export function RankBadge({ rank, className = "" }: { rank: { name: string; color: string | null; stripes: number }; className?: string }) {
  const bg = rank.color ?? "#e4e4e7";
  const text = readableOn(bg);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-black/10 ${className}`} style={{ background: bg, color: text }}>
      {rank.name}
      {rank.stripes > 0 && (
        <span className="flex gap-0.5" role="img" aria-label={`${rank.stripes} stripes`}>
          {Array.from({ length: rank.stripes }, (_, i) => <span key={i} className="h-3 w-1 rounded-sm" style={{ background: text, opacity: 0.8 }} />)}
        </span>
      )}
    </span>
  );
}

/** Black or white text, whichever reads better on a hex background. */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#18181b";
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((x) => Number.parseInt(x, 16) / 255);
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum > 0.55 ? "#18181b" : "#ffffff";
}

/** Bottom sheet, positioned inside the phone frame. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-40 flex items-end" role="dialog" aria-modal="true" aria-label={title}>
      <button className="animate-fade absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Close" tabIndex={-1} />
      <div className="animate-sheet relative w-full rounded-t-[2rem] bg-white px-5 pb-8 pt-3 text-zinc-900 shadow-2xl dark:bg-zinc-900 dark:text-zinc-50">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-zinc-200 dark:bg-zinc-700" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
          <button onClick={onClose} className="rounded-full bg-zinc-100 p-2 text-zinc-500 dark:bg-zinc-800" aria-label="Close">
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** iOS-style on/off switch. */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-zinc-200 dark:bg-zinc-700"}`}
    >
      <span className={`absolute left-0 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}
