// Timezone helpers without a date library. Gyms store their IANA timezone.

/** Wall-clock time in a timezone → UTC Date (handles DST by checking the offset at that instant). */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - t;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

/** Calendar date (y, m, d) of an instant in a timezone. */
export function zonedDate(at: Date, timeZone: string): { year: number; month: number; day: number; weekday: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday!);
  return { year: +p.year!, month: +p.month!, day: +p.day!, weekday };
}

/** Midnight at the start of the day containing `at`, in the timezone, plus `addDays`. */
export function startOfZonedDay(at: Date, timeZone: string, addDays = 0): Date {
  const { year, month, day } = zonedDate(at, timeZone);
  const d = new Date(Date.UTC(year, month - 1, day + addDays));
  return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0, timeZone);
}
