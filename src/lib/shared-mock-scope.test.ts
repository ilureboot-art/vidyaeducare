import {describe,it,expect} from 'vitest';
import {S45_SHARED_SCOPE,S45_SHARED_MEDIUMS,validSharedMockScope,visibleMockForMedium,sharedMockMediumAllowed} from './shared-mock-scope';
import {buildAcademicBatch,type ReviewedBank} from './academic-batch-import';
import {exactSharedReviewedBank,exactSharedAudit} from './shared-mock-reviewed-bank';
const test={sharedAcademicScope:S45_SHARED_SCOPE,supportedMediums:[...S45_SHARED_MEDIUMS],board:'SSC',standard:'5th',subject:'Maths I',subjectId:'math',medium:'Marathi',v122:true,published:true,approval:'APPROVED',accessCategory:'PAID',testSetId:'ACAD_'+'a'.repeat(64),revision:'rev',dateTime:'2027-06-06T05:30:00.000Z'};
const draft={id:'draft',name:'review-batch',board:'SSC',standard:'5th',subject:'Maths I',medium:'Marathi',accessCategory:'PAID',setNumber:'1',chapters:[{part:'1',number:'1',en:'Numbers',mr:'संख्या',concepts:['number']}],sourceCommit:'a'.repeat(40),reviewRef:'b'.repeat(40),questions:Array.from({length:25},(_,i)=>({id:'u'+i,text:{en:'English '+i,mr:'मराठी '+i},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}}))} as ReviewedBank;
describe('scoped shared academic schedule',()=>{
 it('shows the same canonical schedule in three mediums, rejects malformed scope and preserves ordinary behavior',()=>{
  expect(validSharedMockScope(test)).toBe(true);
  for(const m of S45_SHARED_MEDIUMS)expect(sharedMockMediumAllowed(test,m)).toBe(true);
  expect(visibleMockForMedium(test,'Hindi')).toBe(false);
  for(const change of [{standard:'6th'},{accessCategory:'FREE'},{subjectId:'science'},{dateTime:'2028-04-01T00:00:00+05:30'},{supportedMediums:['Marathi','English','English']},{published:false},{revision:''},{sharedAcademicScope:'unknown'}]){
    expect(visibleMockForMedium({...test,...change},'Marathi')).toBe(false);
  }
  expect(visibleMockForMedium({v122:true,medium:'English'},'Marathi')).toBe(false);
  expect(visibleMockForMedium({v122:true,medium:'English'},'English')).toBe(true);
  expect(visibleMockForMedium({medium:'English'},'Marathi')).toBe(true);
 });
 it('requires the exact imported bank body and matching academic audit revision',()=>{
  const p=buildAcademicBatch([draft],[])[0];
  const saved={...p.bank,approval:'APPROVED',academicRevision:'rev'};
  expect(exactSharedReviewedBank(saved)).toBe(true);
  expect(exactSharedReviewedBank({...saved,reviewRef:'c'.repeat(40)})).toBe(false);
  expect(exactSharedReviewedBank({...saved,questions:saved.questions.slice(1)})).toBe(false);
  const audit={action:'academic_set_approval',entityId:saved.id,sourceDigest:saved.sourceDigest,sourceCommit:saved.sourceCommit,reviewRef:saved.reviewRef,questionIds:saved.questions.map(q=>q.id)};
  expect(exactSharedAudit(saved,audit)).toBe(true);
  expect(exactSharedAudit(saved,{...audit,questionIds:[...audit.questionIds].reverse()})).toBe(false);
 });
});
