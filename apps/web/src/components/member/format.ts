// Date and number formatting for the member app, always in the gym's timezone.

export function timeParts(iso: string, timeZone: string): { time: string; ampm: string } {
  const s = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const [time = s, ampm = ""] = s.split(/\s+/);
  return { time, ampm };
}

export function timeLabel(iso: string, timeZone: string): string {
  const { time, ampm } = timeParts(iso, timeZone);
  return `${time} ${ampm}`.trim();
}

export function endLabel(iso: string, durationMin: number, timeZone: string): string {
  return timeLabel(new Date(new Date(iso).getTime() + durationMin * 60_000).toISOString(), timeZone);
}

/** YYYY-MM-DD in the timezone. Used to group sessions by day. */
export function dayKey(at: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

export function dayLabel(at: Date | string, timeZone: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, ...opts }).format(new Date(at));
}

export function hourIn(iso: string, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(iso)));
}

export function partOfDay(iso: string, timeZone: string): "Morning" | "Afternoon" | "Evening" {
  const h = hourIn(iso, timeZone);
  return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
}

export function money(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

const units: Record<string, string> = { kg: "kg", lb: "lb", reps: "reps", meters: "m", calories: "cal", rounds: "rds", points: "pts" };

/** 492 seconds → "8:12"; 225 lb → "225 lb". */
export function benchmarkValue(value: number, unit: string): string {
  if (unit === "seconds") {
    const m = Math.floor(value / 60);
    const s = Math.round(value % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  const n = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${n} ${units[unit] ?? unit}`;
}

/** Check-in opens an hour before start and closes when the class ends (mirrors app_check_in). */
export function checkInState(startsAt: string, durationMin: number, now: number): "early" | "open" | "over" {
  const start = new Date(startsAt).getTime();
  if (now < start - 60 * 60_000) return "early";
  if (now > start + durationMin * 60_000) return "over";
  return "open";
}

export function relativeStart(startsAt: string, now: number): string {
  const mins = Math.round((new Date(startsAt).getTime() - now) / 60_000);
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `in ${h}h`;
  const d = Math.round(h / 24);
  return d === 1 ? "tomorrow" : `in ${d} days`;
}
