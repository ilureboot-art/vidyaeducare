import {describe,it,expect} from 'vitest';
import {S6_SCOPE,S6_START,S6_CLOSE,S6_VARIANTS,s6TestId,s6BankId,s6Revision,isS6Scope,s6ScopeVariant,s6MediumAllowed} from './s6-english-scope';
import {visibleMockForMedium} from './shared-mock-scope';
import {exactS6Questions,makeS6Bank,exactS6Bank,exactS6Audit} from './s6-english-reviewed-bank';
const row=(v:typeof S6_VARIANTS[number])=>({id:s6TestId(v),testSetId:s6BankId(v),revision:s6Revision(v),sharedAcademicScope:S6_SCOPE,supportedMediums:[...v.supportedMediums],medium:v.medium,board:'SSC',standard:'6th',subject:'English',subjectId:'english',dateTime:S6_START,closesAt:S6_CLOSE,duration:20,v122:true,published:true,approval:'APPROVED',accessCategory:'FREE',status:'PUBLISHED'});
describe('exact scoped grade 6 English route',()=>{
 it('uses disjoint medium visibility in the actual profile helper',()=>{
  const [a,b]=S6_VARIANTS.map(row);
  for(const medium of ['Marathi','Semi-English','English']){
   expect([a,b].filter(t=>visibleMockForMedium(t,medium))).toHaveLength(1);
   expect(s6MediumAllowed(a,medium)).toBe(medium!=='English');
   expect(s6MediumAllowed(b,medium)).toBe(medium==='English');
  }
  expect(visibleMockForMedium(a,'Hindi')).toBe(false);
  expect(visibleMockForMedium(b,'Hindi')).toBe(false);
 });
 it('does not fall through to generic admission when marker is deleted or corrupted',()=>{
  for(const v of S6_VARIANTS){
   const t=row(v);
   for(const edit of [{sharedAcademicScope:undefined},{sharedAcademicScope:'bad'},{dateTime:S6_CLOSE},{closesAt:S6_START},{revision:'bad'},{duration:30},{approval:'PENDING'},{board:'CBSE'},{standard:'5th'},{accessCategory:'PAID'},{published:false},{supportedMediums:['Marathi','English','Semi-English']}]) {
    const bad={...t,...edit};expect(isS6Scope(bad)).toBe(true);expect(s6ScopeVariant(bad)).toBeUndefined();expect(visibleMockForMedium(bad,v.medium)).toBe(false);
   }
  }
 });
 it('fails closed for even well-formed unpinned or fabricated English questions',()=>{
  for(const v of S6_VARIANTS){
   const questions=Array.from({length:25},(_,i)=>({id:`S6-${v.code}-20270103-Q${String(i+1).padStart(2,'0')}`,text:'Fake stem '+i,options:['A','B','C','D'],correctIndex:1}));
   expect(exactS6Questions(v,questions)).toBe(false);
   expect(()=>makeS6Bank(v,questions,'a'.repeat(40))).toThrow();
   expect(exactS6Bank(v,{id:s6BankId(v),questions})).toBe(false);
  }
 });
 it('does not accept missing audit evidence',()=>{
  const fake={id:'fake',sourceDigest:'fake',reviewRef:'fake',questions:[]} as unknown as Parameters<typeof exactS6Audit>[0];
  expect(exactS6Audit(fake,undefined)).toBe(false);expect(exactS6Audit(fake,{academicReviewAttested:false})).toBe(false);
 });
});
