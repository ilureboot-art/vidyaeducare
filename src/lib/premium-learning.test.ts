import {describe,it,expect} from 'vitest';
import {premiumAccess,defaultPremiumFlags,premiumFlags,validPremiumFlags,learningReport,nextPractice,nextDifficulty,type Evidence,type Mistake} from './premium-learning';
const now=Date.parse('2026-12-22T05:00:00Z');
const student={parentId:'parent',academic:{standard:'12th',stream:'Science'},mockTestEntitlement:{status:'ACTIVE',accessType:'PAID_SUBSCRIPTION',verifiedPaid:true,startsAt:new Date(now-1).toISOString(),expiresAt:new Date(now+1000).toISOString()}};
const rows:Evidence[]=[{id:'1',kind:'MockArena',subject:'Math',standard:'12th',date:now,correct:5,total:25,seconds:300},{id:'2',kind:'MockArena',subject:'Math',standard:'12th',date:now-1,correct:9,total:10,seconds:100,chapter:{en:'Algebra',mr:'बीजगणित'}},{id:'3',kind:'QuizClash',subject:'QuizClash',standard:'12th',date:now,correct:20,total:25,seconds:200}];
const mistake=(id:string,difficulty:1|2|3):Mistake=>({id,subject:'Math',text:{en:'Q',mr:'प्रश्न'},options:{en:['a','b','c','d'],mr:['अ','ब','क','ड']},correctIndex:0,selectedIndex:1,date:now,difficulty});
describe('premium entitlement and learning',()=>{
 it.each(['4th','5th','6th','7th','8th','9th','10th','11th','12th'])('allows active owned paid access for %s',standard=>expect(premiumAccess({...student,academic:{standard}}, {},'parent',now)).toBe(true));
 it.each(['Arts','Commerce','Science'])('supports HSC %s',stream=>expect(premiumAccess({...student,academic:{standard:'11th',stream}}, {},'parent',now)).toBe(true));
 it('rejects other family, missing account, inactive account, archived student and exact expiry',()=>{
   expect(premiumAccess(student,{},'other',now)).toBe(false);
   expect(premiumAccess(student,null,'parent',now)).toBe(false);
   expect(premiumAccess(student,{status:'Inactive'},'parent',now)).toBe(false);
   expect(premiumAccess({...student,archived:true},{},'parent',now)).toBe(false);
   expect(premiumAccess(student,{},'parent',now+1000)).toBe(false);
 });
 it('rejects free, complimentary, future and unverified grants',()=>{
   for(const override of [{accessType:'ADMIN_COMPLIMENTARY'},{status:'EXPIRED'},{verifiedPaid:false},{startsAt:new Date(now+1).toISOString()},{expiresAt:'bad'}]){
     expect(premiumAccess({...student,mockTestEntitlement:{...student.mockTestEntitlement,...override}},{},'parent',now)).toBe(false);
   }
 });
 it('defaults only absent configuration; rejects malformed controls',()=>{
   expect(premiumFlags(undefined)).toEqual(defaultPremiumFlags);
   expect(Object.values(premiumFlags(null))).toEqual(Array(7).fill(false));
   expect(validPremiumFlags(defaultPremiumFlags)).toBe(true);expect(validPremiumFlags({weakness:true})).toBe(false);
 });
 it('computes weighted accuracy, deduplicates, ignores bad results, prioritizes weak subject, respects study goals',()=>{
   const r=learningReport([...rows,rows[0],{...rows[0],id:'bad',correct:999}],[mistake('1',1)],defaultPremiumFlags,{targetAccuracy:75,weeklyTests:2},false);
   expect(r.evidenceCount).toBe(3);expect(r.analytics?.overall?.accuracy).toBe(57);
   expect(r.weaknesses?.[0].label).toBe('Math');expect(r.weaknesses?.[0].accuracy).toBe(40);
   expect(r.plan?.length).toBe(2);expect(r.plan?.[0].subject).toBe('Math');
   expect(r.chapters?.length).toBe(1);expect(r.notebook?.length).toBe(1);
 });
 it('individual feature controls suppress private outputs and empty evidence is not fabricated',()=>{
   const r=learningReport([],[],premiumFlags(null),{},false);
   expect(r.analytics).toBeNull();expect(r.notebook).toBeNull();expect(r.practice).toBeNull();
   expect(r.parent).toBeNull();expect(r.plan).toBeNull();expect(r.weaknesses).toBeNull();
   expect(learningReport([],[],defaultPremiumFlags,{},false).analytics?.overall).toBeNull();
 });
 it('adaptive practice adjusts level, avoids repeated questions and remains bounded',()=>{
   const pool=[mistake('a',1),mistake('b',2),mistake('c',3)];
   expect(nextPractice(pool,[],2)?.id).toBe('b');expect(nextDifficulty(2,true)).toBe(3);
   expect(nextPractice(pool,['b'],3)?.id).toBe('c');expect(nextDifficulty(1,false)).toBe(1);
   expect(nextPractice(pool,['a','b','c'],1)).toBeNull();
 });
});