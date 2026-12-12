import {describe,it,expect} from 'vitest';
import {previewQuizClashPrizes,QUIZCLASH_PRIZE_SHARES} from './quizclash-prize-policy-v12';
const rows=Array.from({length:10},(_,i)=>({studentId:String(i),rank:i+1}));
describe('Top five prize policy',()=>{
 it('allocates exactly five prizes with approved shares',()=>{
 const p=previewQuizClashPrizes(rows,100000);
 expect(p.awards.map(a=>a.amountPaise)).toEqual([35000,25000,20000,12000,8000]);
 expect(p.unallocatedPaise).toBe(0);
 expect(QUIZCLASH_PRIZE_SHARES.reduce((a,b)=>Number(a)+b,0 as number)).toBe(100);
 });
 it('holds boundary ties',()=>expect(previewQuizClashPrizes([...rows.slice(0,5),{studentId:'tie',rank:5}],100).status).toBe('TIE_REVIEW_REQUIRED'));
 it('holds joint ranks',()=>expect(previewQuizClashPrizes([{studentId:'a',rank:1},{studentId:'b',rank:1}],100).awards).toEqual([]));
 it('preserves unallocated shares and rounding',()=>expect(previewQuizClashPrizes(rows.slice(0,1),101).unallocatedPaise).toBe(66));
 it('rejects duplicate students',()=>expect(()=>previewQuizClashPrizes([rows[0],rows[0]],100)).toThrow());
 it('never enables settlement',()=>expect(previewQuizClashPrizes(rows,100).cashSettlementEnabled).toBe(false));
});
