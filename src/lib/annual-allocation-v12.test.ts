import {describe,it,expect} from 'vitest';
import {allocateAnnual,validateAnnualDraft} from './annual-allocation-v12';
const ids=(n:number)=>Array.from({length:n},(_,i)=>'c'+i);
describe('annual allocation',()=>{
 for(let n=10;n<=40;n++) it('allocates '+n+' chapters',()=>{
  const chapters=ids(n);
  const slots=allocateAnnual(chapters,n<=20?chapters.slice(0,20-n):[]);
  expect(slots).toHaveLength(20);
  expect([...new Set(slots.flat())]).toEqual(chapters);
  expect(slots.filter(s=>s.length===2)).toHaveLength(Math.max(0,n-20));
 });
 it('rejects missing approvals',()=>expect(()=>allocateAnnual(ids(14))).toThrow());
 it('rejects duplicate chapters',()=>expect(()=>allocateAnnual(Array(20).fill('c'))).toThrow());
 it('rejects unsupported counts',()=>{expect(()=>allocateAnnual(ids(9))).toThrow();expect(()=>allocateAnnual(ids(41))).toThrow();});
});
describe('annual question validation',()=>{
 const slots=allocateAnnual(ids(20));
 const fixture=()=>slots.map((s,i)=>Array.from({length:25},(_,j)=>({id:i+'-'+j,chapterId:s[0],medium:'MARATHI',status:'VERIFIED'})));
 it('accepts 500 unique questions',()=>expect(validateAnnualDraft(slots,fixture(),'MARATHI').uniqueQuestions).toBe(500));
 it('rejects duplicate IDs',()=>{const q=fixture();q[1][0].id=q[0][0].id;expect(()=>validateAnnualDraft(slots,q,'MARATHI')).toThrow();});
 it('rejects wrong medium',()=>{const q=fixture();q[0][0].medium='ENGLISH';expect(()=>validateAnnualDraft(slots,q,'MARATHI')).toThrow();});
 it('rejects wrong chapter',()=>{const q=fixture();q[0][0].chapterId='wrong';expect(()=>validateAnnualDraft(slots,q,'MARATHI')).toThrow();});
 it('rejects unverified questions',()=>{const q=fixture();q[0][0].status='DRAFT';expect(()=>validateAnnualDraft(slots,q,'MARATHI')).toThrow();});
 it('rejects incomplete slot',()=>{const q=fixture();q[0].pop();expect(()=>validateAnnualDraft(slots,q,'MARATHI')).toThrow();});
});
