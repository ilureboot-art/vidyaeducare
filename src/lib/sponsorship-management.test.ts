import {describe,it,expect} from 'vitest';
import {allocation,paise,configInput,defaultSponsorConfig,packageAmount,cycleFor,cycleEnd,istDay,changeCycle,emptyCycle,freezeEligible,receiptReference,storedConfig} from './sponsorship-management';
describe('Sponsorship calculations and controls',()=>{
 it('uses exact integer paise and rejects invalid amounts',()=>{
  expect(paise('12.09')).toBe(1209);
  for(const x of ['0','-1','1.001','NaN','1e3','10000001'])expect(()=>paise(x)).toThrow();
 });
 it('enforces voluntary sponsor minimums and configured package pricing',()=>{
  expect(()=>packageAmount(defaultSponsorConfig,'IBA','custom','9.99')).toThrow();
  expect(packageAmount(defaultSponsorConfig,'IBA','custom','10').amountPaise).toBe(1000);
  expect(packageAmount(defaultSponsorConfig,'EXTERNAL','custom','1').amountPaise).toBe(100);
  const cfg={...defaultSponsorConfig,packages:[{id:'starter',name:'Starter',description:'',amountPaise:5000,active:true}]};
  expect(packageAmount(cfg,'IBA','starter','1').amountPaise).toBe(5000);
  expect(()=>packageAmount(cfg,'EXTERNAL','unknown','50')).toThrow();
 });
 it('defaults to hold, fails closed, requires payee, rejects malformed UPI and duplicate packages',()=>{
  expect(storedConfig(undefined).collectionOpen).toBe(false);
  expect(()=>configInput({...defaultSponsorConfig,collectionOpen:true})).toThrow();
  expect(()=>storedConfig({collectionOpen:true})).toThrow();
  expect(()=>configInput({...defaultSponsorConfig,upiId:'invalid'})).toThrow();
  const p={id:'same',name:'Name',description:'',amountPaise:2000,active:true};
  expect(()=>configInput({...defaultSponsorConfig,packages:[p,p]})).toThrow();
 });
 it('uses IST and correct monthly cycles, including leap years',()=>{
  expect(istDay(Date.parse('2028-02-15T18:30:00Z'))).toBe('2028-02-16');
  expect(cycleFor('2028-02-15')).toBe('2028-02-1');
  expect(cycleFor('2028-02-16')).toBe('2028-02-2');
  expect(cycleEnd('2028-02-2')).toBe('2028-02-29');
  expect(()=>cycleFor('2026-02-30')).toThrow();
 });
 it('conserves every paise in 13 separate groups',()=>{
  for(const n of [0,100,1000,130000,999999,1000000000]){
   const r=allocation(n);
   expect(r.groups).toHaveLength(13);
   expect(new Set(r.groups.map(g=>g.id)).size).toBe(13);
   expect(r.groups.filter(g=>g.standard>=11)).toHaveLength(6);
   expect(r.groups.reduce((a,g)=>a+g.poolPaise,0)+r.platformPaise+r.roundingPaise).toBe(n);
   expect(r.platformPaise).toBe(Math.floor(n/5));
   expect(r.cashSettlementEnabled).toBe(false);
   expect(r.shares).toEqual([35,25,20,12,8]);
  }
 });
 it('prevents negative counts, frozen edits, premature closing and unreconciled closing',()=>{
  const pending=changeCycle(emptyCycle,0,0,1);
  const settled=changeCycle(pending,1000,1,-1);
  expect(settled).toEqual({receivedPaise:1000,verifiedCount:1,pendingCount:0,status:'OPEN'});
  expect(()=>changeCycle(emptyCycle,0,0,-1)).toThrow();
  expect(()=>changeCycle({...settled,status:'FROZEN'},1000,1,0)).toThrow();
  expect(()=>freezeEligible(pending,'2026-12-1',true,Date.parse('2026-12-17'))).toThrow();
  expect(()=>freezeEligible(settled,'2026-12-1',true,Date.parse('2026-12-15'))).toThrow();
  expect(()=>freezeEligible(settled,'2026-12-1',false,Date.parse('2026-12-17'))).toThrow();
  expect(()=>freezeEligible(settled,'2026-12-1',true,Date.parse('2026-12-17'))).not.toThrow();
 });
 it('normalizes the shared transaction reference format',()=>{
  expect(receiptReference(' abc 123 ')).toBe('ABC123');
  expect(()=>receiptReference('abc')).toThrow();
 });
});
