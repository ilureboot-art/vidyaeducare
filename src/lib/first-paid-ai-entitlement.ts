// Pure policy helper; no database writes or payment operations.
export function calendarMonthAfter(start: Date): Date {
  if (!Number.isFinite(start.getTime())) throw new Error('Invalid start date');
  const end = new Date(start.getTime());
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const last = new Date(end.getTime());
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(day, last.getUTCDate()));
  return end;
}
export function firstPaidAiEligibility(input: {
  verifiedPaidMockPurchase: boolean;
  priorPaidMockPurchase: boolean;
  priorOfferGranted: boolean;
  rolloutEnabled: boolean;
}): boolean {
  return input.rolloutEnabled && input.verifiedPaidMockPurchase &&
    !input.priorPaidMockPurchase && !input.priorOfferGranted;
}
export function preserveAiExpiry(existing: Date | null, offerExpiry: Date): Date {
  if (!Number.isFinite(offerExpiry.getTime()) ||
      (existing && !Number.isFinite(existing.getTime()))) throw new Error('Invalid expiry');
  return new Date(Math.max(existing?.getTime() ?? 0, offerExpiry.getTime()));
}
