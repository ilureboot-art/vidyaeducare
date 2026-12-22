import { describe, expect, it } from 'vitest';
import { calendarMonthsFrom, packageTermError, subscriptionPeriod } from './subscription-period';
import { getMockTestAccess } from './mock-test-access';
import { accessRecord } from './quiz-clash-access-policy';

describe('subscription calendar and access', () => {
  it.each([
    ['2028-01-31T18:00:00Z',1,'2028-02-29T18:00:00.000Z'],
    ['2027-01-31T20:00:00Z',1,'2027-02-28T20:00:00.000Z'],
    ['2028-02-29T12:00:00Z',12,'2029-02-28T12:00:00.000Z'],
    ['2026-12-22T04:30:00Z',3,'2027-03-22T04:30:00.000Z'],
  ] as const)('clamps month ends in IST (%s, %i)', (start, term, expiry) => {
    expect(calendarMonthsFrom(new Date(start), term).toISOString()).toBe(expiry);
  });
  it('validates dynamic catalog duration and names', () => {
    expect(packageTermError([1,3,6,12,2].map(months => ({name: 'Plan '+months, months})))).toBeNull();
    expect(packageTermError([{name:'A', months:0}])).not.toBeNull();
    expect(packageTermError([{name:'A', months:1},{name:' a ',months:3}])).not.toBeNull();
    expect(packageTermError([{name:'A', months:1,freeAiMonths:0.5}])).not.toBeNull();
  });
  it.each([1,3,6,12])('removes paid access precisely at %i month expiry, preserving free access policy', months => {
    const term = subscriptionPeriod(new Date('2027-04-15T05:00:00Z'), months);
    const e = {version:1, accessType:'PAID_SUBSCRIPTION', status:'ACTIVE', verifiedPaid:true, productId:'mock', purchaseTransactionId:'order', ...term} as const;
    const test = { dateTime: '2027-05-01T05:30:00Z', accessCategory: 'PAID' } as const;
    const end = Date.parse(term.expiresAt);
    expect(getMockTestAccess(true,test,e,new Date(end-1)).isPaid).toBe(true);
    expect(getMockTestAccess(true,test,e,new Date(end)).hasAccess).toBe(false);
    const student = {mockTestEntitlement:e};
    expect(accessRecord('s',student,'RESTRICT_ALL',undefined,end-1).paid).toBe(true);
    expect(accessRecord('s',student,'RESTRICT_ALL',undefined,end).paid).toBe(false);
    expect(accessRecord('s',student,'ALLOW_ALL',undefined,end).decision).toBe('ELIGIBLE');
  });
});
