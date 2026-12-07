import {describe,it,expect} from 'vitest';
import {allocate,scheduleSlots,accessMode,above80,perTestCash,monthlyCandidate,type Attempt} from './academic-policy-v2';
const ids=(n:number)=>Array.from({length:n},(_,i)=>String(i+1));
describe('academic V2 foundation',()=>{
 it('preserves ordered chapters',()=>{for(let n=20;n<=40;n++){expect(allocate(ids(n))).toHaveLength(20);expect(allocate(ids(n)).flat()).toEqual(ids(n));}expect(allocate(ids(23)).slice(-3)).toEqual([['18','19'],['20','21'],['22','23']]);});
 it('allocates ten chapters twice',()=>expect(allocate(ids(10))).toEqual(ids(10).flatMap(x=>[[x],[x]])));
 it('rejects unsupported chapter counts',()=>expect(()=>allocate(ids(19))).toThrow());
 it('schedules June through March',()=>{const s=scheduleSlots(2027);expect(s).toHaveLength(20);expect(s[0].month).toBe(6);expect(s[19]).toMatchObject({year:2028,month:3});});
 it('defaults language subjects to free and supports overrides',()=>{expect(accessMode('mr')).toBe('FREE');expect(accessMode(null)).toBe('PAID');expect(accessMode('mr','PAID')).toBe('PAID');});
 it('uses strict threshold',()=>{expect(above80(20,25)).toBe(false);expect(above80(21,25)).toBe(true);});
 it('excludes free attempts and includes lower paid scores in monthly aggregate',()=>{const a:Attempt={studentId:'a',standard:4,testId:'1',access:'PAID',verifiedPaid:true,live:true,valid:true,score:21,max:25};expect(perTestCash(a)).toBe(true);expect(perTestCash({...a,access:'FREE'})).toBe(false);expect(monthlyCandidate([a,{...a,testId:'2',score:19},{...a,testId:'3',access:'FREE'}])).toEqual({score:40,max:50,eligible:false,count:2});});
});
