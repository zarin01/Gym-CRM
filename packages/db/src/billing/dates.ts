// Billing dates and money rules. Pure functions, unit tested (test/billing-dates.test.ts).
import { zonedDate } from "../time.ts";

export type Interval = "week" | "month" | "year";

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parts = (date: string) => date.split("-").map(Number) as [number, number, number];
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The gym's calendar date at this instant: bills go out on the gym's day, not UTC's. */
export function localDate(at: Date, timeZone: string): string {
  const { year, month, day } = zonedDate(at, timeZone);
  return isoDate(year, month, day);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return isoDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Next bill date after `date`. Months keep the original day of the month
 * (`anchorDay`, from the start date), clamped to short months: a member who
 * joined on the 31st pays Jan 31, Feb 28, Mar 31.
 */
export function addPeriod(date: string, interval: Interval, anchorDay?: number): string {
  if (interval === "week") return addDays(date, 7);
  const [y, m, d] = parts(date);
  const anchor = anchorDay ?? d;
  if (interval === "year") return isoDate(y + 1, m, Math.min(anchor, daysInMonth(y + 1, m)));
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return isoDate(ny, nm, Math.min(anchor, daysInMonth(ny, nm)));
}

/** Day of month a membership bills on (its start date's day). */
export const anchorDayOf = (startDate: string) => parts(startDate)[2];

/**
 * Autopay retry schedule after a failed card: 1, 3, 5 and 7 days after each
 * failure (about two weeks in all), then it stays on the past-due list for
 * staff. Updating the card retries straight away.
 */
export const RETRY_DAYS = [1, 3, 5, 7] as const;

export function nextRetryAt(failures: number, now: Date): Date | null {
  const days = RETRY_DAYS[failures - 1];
  return days === undefined ? null : new Date(now.getTime() + days * 86_400_000);
}

/**
 * Family pricing: the first person a payer has on recurring plans pays full
 * price; each additional person pays the plan's family price, if it has one.
 */
export function priceFor(plan: { priceCents: number; familyPriceCents: number | null }, othersOnPayer: number): number {
  return othersOnPayer > 0 && plan.familyPriceCents !== null ? plan.familyPriceCents : plan.priceCents;
}

export function formatMoney(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}
