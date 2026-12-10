import { describe, it, expect } from 'vitest';
import { calendarMonthAfter, firstPaidAiEligibility, preserveAiExpiry } from './first-paid-ai-entitlement';

describe('first paid AI eligibility', () => {
  for (const paid of [false, true])
    for (const prior of [false, true])
      for (const granted of [false, true])
        for (const enabled of [false, true])
          it(`paid=${paid} prior=${prior} granted=${granted} enabled=${enabled}`, () => {
            expect(firstPaidAiEligibility({verifiedPaidMockPurchase: paid, priorPaidMockPurchase: prior, priorOfferGranted: granted, rolloutEnabled: enabled})).toBe(paid && !prior && !granted && enabled);
          });
});
describe('calendar expiry UTC', () => {
  it.each([
    ['2026-01-31T12:00:00Z','2026-02-28T12:00:00Z'],
    ['2028-01-31T12:00:00Z','2028-02-29T12:00:00Z'],
    ['2026-12-31T12:00:00Z','2027-01-31T12:00:00Z'],
    ['2026-03-31T12:00:00Z','2026-04-30T12:00:00Z'],
    ['2026-06-15T12:00:00Z','2026-07-15T12:00:00Z'],
  ])('clamps %s to %s', (start, end) => {
    const date = new Date(start);
    expect(calendarMonthAfter(date).getTime()).toBe(new Date(end).getTime());
    expect(date.getTime()).toBe(new Date(start).getTime());
  });
  it('rejects invalid date', () => expect(() => calendarMonthAfter(new Date(NaN))).toThrow());
});
describe('preserve existing access', () => {
  const offer = new Date('2027-01-15T00:00:00Z');
  it.each([null, new Date('2026-12-15T00:00:00Z'), offer, new Date('2027-03-15T00:00:00Z')])('preserves maximum expiry for %s', existing => {
    expect(preserveAiExpiry(existing, offer).getTime()).toBe(Math.max(existing?.getTime() ?? 0, offer.getTime()));
  });
  it('rejects invalid existing expiry', () => expect(() => preserveAiExpiry(new Date(NaN), offer)).toThrow());
  it('rejects invalid offer expiry', () => expect(() => preserveAiExpiry(null, new Date(NaN))).toThrow());
});
