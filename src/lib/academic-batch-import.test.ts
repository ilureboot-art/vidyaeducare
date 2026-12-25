import {describe,it,expect} from 'vitest';
import {buildAcademicBatch,type ReviewedBank} from './academic-batch-import';
const review='a'.repeat(40);
function bank(prefix='A'):ReviewedBank{return {id:'draft',name:prefix,board:'SSC',standard:'5th',subject:'Maths I',medium:'Marathi',accessCategory:'PAID',setNumber:'1',chapters:[{part:'1',number:'1',en:'Roman Numerals',mr:'रोमन संख्याचिन्हे',concepts:['concept']}],sourceCommit:review,reviewRef:review,questions:Array.from({length:25},(_,i)=>({id:prefix+i,text:{en:prefix+' English '+i,mr:prefix+' मराठी '+i},options:{en:['one','two','three','four'],mr:['एक','दोन','तीन','चार']},correctAnswer:{en:'one',mr:'एक'}}))}}
describe('reviewed academic batch import',()=>{
 it('plans deterministic exact reviewed set and does not mutate source',()=>{
  const b=bank();const first=buildAcademicBatch([b],[])[0];expect(first.status).toBe('CREATE');expect(first.id).toBe(buildAcademicBatch([b],[])[0].id);expect(b.approval).toBeUndefined();
 });
 it('holds duplicate stems in either language and preserves old records',()=>{
  const b=bank(),old=bank('legacy');old.questions[2].text.mr=b.questions[0].text.mr;const result=buildAcademicBatch([b],[old])[0];expect(result.status).toBe('HOLD');expect(result.collisions).toEqual(['draft']);
 });
 it('holds existing duplicate question id',()=>{const b=bank(),old=bank('legacy');old.questions[3].id=b.questions[0].id;expect(buildAcademicBatch([b],[old])[0].status).toBe('HOLD');});
 it('returns existing on exact idempotent retry; altered revisions fail closed',()=>{
  const b=bank(),p=buildAcademicBatch([b],[])[0];const stored={...p.bank,approval:'APPROVED',academicRevision:'rev'};expect(buildAcademicBatch([b],[stored])[0].status).toBe('EXISTS');
  const changed={...stored,questions:stored.questions.map((q,i)=>i? q:{...q,text:{...q.text,en:'changed'}})};expect(()=>buildAcademicBatch([b],[changed])).toThrow('Existing ID has changed');
 });
 it('rejects invalid options, missing review, or duplicate stems across candidate banks',()=>{
  const b=bank();b.questions[0].correctAnswer.mr='दोन';expect(()=>buildAcademicBatch([b],[])).toThrow();expect(()=>buildAcademicBatch([{...bank(),reviewRef:''}],[])).toThrow();
  const a=bank(),c=bank('B');c.questions[0].text.en=a.questions[0].text.en;expect(()=>buildAcademicBatch([a,c],[])).toThrow('repeats in manifest');
 });
});
