// The "Office confirmed with DILG on" date at Activate (slice 2.3.2): today or up to
// 60 days back, Philippine time (user, 2026-12-29). public.admin_activate_barangay
// holds the same rule and decides; the date field uses it for its min and max.

export const DILG_MAX_DAYS_AGO = 60;

/** A calendar date in Manila as YYYY-MM-DD. */
export function manilaDate(at: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The dates the field accepts, as YYYY-MM-DD. */
export function dilgDateRange(now: Date): { min: string; max: string } {
  const max = manilaDate(now);
  const min = new Date(`${max}T00:00:00Z`);
  min.setUTCDate(min.getUTCDate() - DILG_MAX_DAYS_AGO);
  return { min: min.toISOString().slice(0, 10), max };
}

/** A real calendar date written YYYY-MM-DD (what a date field sends). */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
