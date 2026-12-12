import {describe,it,expect} from 'vitest';
import {allocate,scheduleSlots,accessMode,above80,perTestCash,monthlyCandidate,type Attempt} from './academic-policy-v2';
const ids=(n:number)=>Array.from({length:n},(_,i)=>String(i+1));
describe('academic V2 foundation',()=>{
 it('preserves ordered chapters',()=>{for(let n=20;n<=40;n++){expect(allocate(ids(n))).toHaveLength(20);expect(allocate(ids(n)).flat()).toEqual(ids(n));}expect(allocate(ids(23)).slice(-3)).toEqual([['18','19'],['20','21'],['22','23']]);});
 it('allocates ten chapters twice',()=>expect(allocate(ids(10))).toEqual(ids(10).flatMap(x=>[[x],[x]])));
 it('rejects unsupported chapter counts',()=>expect(()=>allocate(ids(19))).toThrow());
 it('schedules June through March',()=>{const s=scheduleSlots(2027);expect(s).toHaveLength(20);expect(s[0].month).toBe(6);expect(s[19]).toMatchObject({year:2028,month:3});});
 it('keeps Marathi and Hindi free and prevents legacy overrides',()=>{for(const language of ['mr','hi']){expect(accessMode(language)).toBe('FREE');expect(accessMode(language,'PAID')).toBe('FREE')}for(const language of [null,'en'])expect(accessMode(language,'FREE')).toBe('PAID')});
 it('uses strict threshold',()=>{expect(above80(20,25)).toBe(false);expect(above80(21,25)).toBe(true);});
 it('excludes free attempts and includes lower paid scores in monthly aggregate',()=>{const a:Attempt={studentId:'a',standard:4,testId:'1',access:'PAID',verifiedPaid:true,live:true,valid:true,score:21,max:25};expect(perTestCash(a)).toBe(true);expect(perTestCash({...a,access:'FREE'})).toBe(false);expect(monthlyCandidate([a,{...a,testId:'2',score:19},{...a,testId:'3',access:'FREE'}])).toEqual({score:40,max:50,eligible:false,count:2});});
});

import { academicAccessSnapshot, academicSlotDates, standardTopperCandidates } from './academic-policy-v2';

describe('academic schedules and policy snapshots', () => {
  const dates = scheduleSlots(2027).map(slot =>
    `${slot.year}-${String(slot.month).padStart(2, '0')}-0${slot.monthlyTestNumber}T09:00`);
  it('validates local calendar dates and assigns 900-second slots in IST', () => {
    expect(academicSlotDates(2027, dates)[0]).toMatchObject({
      startsAt: '2027-06-01T03:30:00.000Z', durationSeconds: 900,
    });
    const invalid = [...dates];
    invalid[0] = '2027-06-31T09:00';
    expect(() => academicSlotDates(2027, invalid)).toThrow();
    invalid[0] = dates[1];
    expect(() => academicSlotDates(2027, invalid)).toThrow();
  });

  it('records the effective version without overriding V12.1 access', () => {
    const overrides = [{ version: 2, effectiveFrom: '2027-07-01T00:00:00+05:30', access: 'PAID' as const }];
    expect(academicAccessSnapshot(null, [], '2027-06-01T09:00:00+05:30').access).toBe('PAID');
    expect(academicAccessSnapshot('mr', overrides, '2027-06-01T09:00:00+05:30').access).toBe('FREE');
    expect(academicAccessSnapshot('mr', overrides, '2027-07-01T00:00:00+05:30')).toMatchObject({
      access: 'FREE', policyVersion: 2,
    });
  });

  it('groups by standard, retains unresolved ties and disables payment', () => {
    const attempt: Attempt = { studentId: 'a', standard: 4, testId: 't1', access: 'PAID', verifiedPaid: true, live: true, valid: true, score: 22, max: 25 };
    const reviewed = standardTopperCandidates([
      attempt, { ...attempt, studentId: 'b' }, { ...attempt, studentId: 'c', standard: 5 },
      { ...attempt, studentId: 'd', standard: 5, score: 20 },
      { ...attempt, studentId: 'a', testId: 'free', access: 'FREE', score: 25 },
    ]);
    expect(reviewed.map(row => row.leadingCandidates.map(candidate => candidate.studentId))).toEqual([['a', 'b'], ['c']]);
    expect(reviewed.every(row => !row.automaticSettlement)).toBe(true);
  });
});
