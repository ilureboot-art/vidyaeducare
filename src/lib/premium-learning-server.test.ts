import {beforeEach,describe,expect,it,vi} from 'vitest';
const db=vi.hoisted(()=>{
 const collections:Record<string,Record<string,any>>={};
 const snapshot=(id:string,value:any)=>({id,exists:value!==undefined,data:()=>value});
 const collection=(name:string)=>({
   doc:(id:string)=>({get:async()=>snapshot(id,collections[name]?.[id])}),
   where:(field:string,_operator:string,value:unknown)=>({
     limit:(n:number)=>({get:async()=>{
       const docs=Object.entries(collections[name]??{}).filter(([,row])=>row[field]===value).slice(0,n).map(([id,row])=>snapshot(id,row));
       return {docs,size:docs.length};
     }})
   })
 });
 return {collections,adminDb:{collection,getAll:(...refs:any[])=>Promise.all(refs.map(r=>r.get()))}};
});
vi.mock('@/firebase/admin-init',()=>({adminDb:db.adminDb}));
vi.mock('@/lib/server-auth',()=>({RequestAuthError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {getPremiumLearning} from './premium-learning-server';
import {defaultPremiumFlags} from './premium-learning';
const q={id:'q',text:{en:'Question?',mr:'प्रश्न?'},options:{en:['a','b','c','d'],mr:['अ','ब','क','ड']},correctAnswer:{en:'a',mr:'अ'}};
const now=Date.now();
const iso=(time:number)=>new Date(time).toISOString();
beforeEach(()=>{
 for(const k of Object.keys(db.collections))delete db.collections[k];
 Object.assign(db.collections,{
   users:{parent:{}},
   students:{s:{name:'Demo',parentId:'parent',academic:{standard:'11th',stream:'Commerce',language:'Marathi'},mockTestEntitlement:{status:'ACTIVE',accessType:'PAID_SUBSCRIPTION',verifiedPaid:true,startsAt:iso(now-86400000),expiresAt:iso(now+3600000)}}},
   mockAttemptsV122:{attempt:{owner:'parent',studentId:'s',testId:'test',status:'FINALIZED',finalizedAt:now-3600000,language:'en',questions:[q],answers:{q:1},metadata:{standard:'11th',subject:'Economics',testSetId:'bank',chapters:[{part:'1',number:'1',en:'Intro',mr:'ओळख'}]}}},
   testResults:{'s-test':{serverVerified:true,studentId:'s',testId:'test',score:0,rawScore:0,totalQuestions:1,timeTaken:'50'}},
   quizClashAttemptsV122:{other:{owner:'other',studentId:'s',eventId:'event',state:{status:'FINALIZED'},finalizedAt:now-10000,result:{score:25,max:25,incorrect:0,unanswered:0,durationMs:10}}},
   scheduledTests:{test:{testSetId:'bank',approval:'APPROVED',published:true,dateTime:iso(now-7200000),duration:20}},
   testSets:{bank:{approval:'APPROVED',questions:[q]}}
 });
});
describe('premium server privacy and source gating',()=>{
 it('returns approved closed owned mistakes, real chapter insights, and no other-family quiz',async()=>{
   const data=await getPremiumLearning('parent','s');
   expect(data.evidenceCount).toBe(1);expect(data.analytics?.overall?.accuracy).toBe(0);expect(data.notebook?.[0].selectedIndex).toBe(1);expect(data.notebook?.[0].correctIndex).toBe(0);expect(data.student.stream).toBe('Commerce');
 });
 it('denies cross-family and expired access',async()=>{
   await expect(getPremiumLearning('other','s')).rejects.toMatchObject({status:403});
   db.collections.students.s.mockTestEntitlement.expiresAt=iso(now-1);
   await expect(getPremiumLearning('parent','s')).rejects.toMatchObject({status:403});
 });
 it('withholds question keys on future reuse and active windows',async()=>{
   db.collections.scheduledTests.next={testSetId:'bank',approval:'APPROVED',published:true,dateTime:iso(now+3600000),duration:20};
   const first=await getPremiumLearning('parent','s');expect(first.notebook).toEqual([]);expect(first.practice).toEqual([]);
   delete db.collections.scheduledTests.next;
   db.collections.scheduledTests.test.dateTime=iso(now-1000);
   expect((await getPremiumLearning('parent','s')).notebook).toEqual([]);
 });
 it('withholds changed bank or unapproved source',async()=>{
   db.collections.testSets.bank.approval='PENDING';
   expect((await getPremiumLearning('parent','s')).practice).toEqual([]);
   db.collections.testSets.bank.approval='APPROVED';
   db.collections.testSets.bank.questions=[{...q,text:{en:'Changed',mr:'प्रश्न?'}}];
   expect((await getPremiumLearning('parent','s')).practice).toEqual([]);
 });
 it('rejects unverified or mismatched scoring evidence',async()=>{
   db.collections.testResults['s-test'].rawScore=1;
   expect((await getPremiumLearning('parent','s')).evidenceCount).toBe(0);
 });
 it('independent admin switches remove private features',async()=>{
   db.collections.configs={premiumLearning:{features:{...defaultPremiumFlags,notebook:false,revision:false,adaptive:false}}};
   const data=await getPremiumLearning('parent','s');expect(data.notebook).toBeNull();expect(data.practice).toBeNull();expect(data.analytics?.overall?.accuracy).toBe(0);
 });
});