// Calendar terms are measured in Indian Standard Time, stored as UTC instants.
const IST_OFFSET_MS = 330 * 60 * 1000;
export function isValidSubscriptionMonths(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 1200;
}
export function calendarMonthsFrom(start: Date, months: number): Date {
  if (!Number.isFinite(start.getTime()) || !isValidSubscriptionMonths(months)) throw new RangeError('Invalid subscription duration.');
  const local = new Date(start.getTime() + IST_OFFSET_MS);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + months);
  const monthEnd = new Date(local);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  local.setUTCDate(Math.min(day, monthEnd.getUTCDate()));
  const expiry = new Date(local.getTime() - IST_OFFSET_MS);
  if (!Number.isFinite(expiry.getTime())) throw new RangeError('Invalid subscription expiry.');
  return expiry;
}
export function subscriptionPeriod(start: Date, durationMonths: number) {
  return { durationMonths, startsAt: start.toISOString(), expiresAt: calendarMonthsFrom(start, durationMonths).toISOString() };
}
export function packageTermError(packages: readonly { name: string; months: number; freeAiMonths?: number }[]): string | null {
  const names = new Set<string>();
  for (const pkg of packages) {
    const name = typeof pkg.name === 'string' ? pkg.name.trim().toLowerCase() : '';
    if (!name || names.has(name)) return 'Give each subscription a unique, nonblank package name.';
    names.add(name);
    if (!isValidSubscriptionMonths(pkg.months)) return 'Set duration to a whole number of months (1–1200) for every subscription.';
    if (pkg.freeAiMonths !== undefined && pkg.freeAiMonths !== 0 && !isValidSubscriptionMonths(pkg.freeAiMonths)) return 'Bundled AI duration must be zero or a whole number of months (1–1200).';
  }
  return null;
}
