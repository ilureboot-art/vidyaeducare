import {afterEach,describe,expect,it,vi} from 'vitest';
import {summer} from './season';
import {approvedSummerPins} from './summer-gk-pins';
import {canonicalQuestionsDigest,globalGKAdmission,scopedSummerEventAllowed,scopedSummerSnapshotAllowed,pinnedSummerEventValid,pinnedSummerSnapshotValid} from './summer-gk-admission';

afterEach(()=>vi.unstubAllEnvs());
const all=[...summer(2027),...summer(2028),...summer(2029)];
const approved=all.filter(s=>['4th','5th'].includes(s.standard)&&s.start<Date.UTC(2029,0,1)&&s.competitionMode!=='GK_WEEKLY_LEGACY');
function published(slot:typeof all[number]){
  const r=approvedSummerPins[slot.id]?.revision??'a'.repeat(64);
  return {...slot,kind:'gk',dateTime:new Date(slot.start).toISOString(),closesAt:new Date(slot.end).toISOString(),
   accessCategory:'PAID',approval:'APPROVED',status:'PUBLISHED',published:true,revision:r,frozenRevision:r,curriculumDigest:'b'.repeat(64)};
}
describe('exact scoped GK release',()=>{
 it('is OFF by default and never changes either broad switch',()=>{
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','0');
  vi.stubEnv('ENABLE_GK_ADMISSION','0');vi.stubEnv('ENABLE_V122_QUIZ_ADMISSION','0');
  expect(approved.every(s=>!scopedSummerEventAllowed(s.id,published(s)))).toBe(true);
  expect(approved.every(s=>pinnedSummerEventValid(s.id,published(s)))).toBe(true);
  expect(pinnedSummerSnapshotValid(approved[0].id,published(approved[0]),undefined)).toBe(false);
  expect(globalGKAdmission()).toBe(false);
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','1');
  expect(globalGKAdmission()).toBe(false);
  vi.stubEnv('ENABLE_GK_ADMISSION','1');
  expect(globalGKAdmission()).toBe(false);
  vi.stubEnv('ENABLE_V122_QUIZ_ADMISSION','1');
  expect(globalGKAdmission()).toBe(true);
 });
 it('admits metadata for exactly the 32 pinned paid grade 4/5 events and excludes other years/grades and fifth Sundays',()=>{
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','1');
  expect(approved).toHaveLength(32);
  expect(Object.keys(approvedSummerPins).sort()).toEqual(approved.map(s=>s.id).sort());
  expect(new Set(Object.values(approvedSummerPins).map(p=>p.revision)).size).toBe(32);
  expect(new Set(Object.values(approvedSummerPins).map(p=>p.questionsDigest)).size).toBe(32);
  expect(all.filter(s=>scopedSummerEventAllowed(s.id,published(s))).map(s=>s.id).sort()).toEqual(Object.keys(approvedSummerPins).sort());
  expect(approvedSummerPins['gk-2027-04-04-4'].revision).toBe('0e7d1bdee41e77e8cd44bc36e7d7fc76a16dd559c3aa06d3b8996d7fece9ac6d');
  expect(approvedSummerPins['gk-2028-05-28-5'].revision).toBe('d48ad2d24885cfb0fd35af56b338e822dbff3514331addb1281ec034d6f47bac');
 });
 it('rejects cancellation, wrong mode, grade, revision, paid status, dates, duration and missing snapshots',()=>{
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','1');
  const slot=approved[0], event=published(slot);
  expect(scopedSummerEventAllowed(slot.id,event)).toBe(true);
  for(const tampered of [
   {cancelled:true},{status:'DRAFT'},{approval:'PENDING'},{published:false},{accessCategory:'FREE'},
   {id:'wrong'},{kind:'mock'},{standard:'5th'},{competitionMode:'GK_WEEKLY_LEGACY'},{frozenRevision:'0'.repeat(64)},
   {revision:'0'.repeat(64)},{curriculumDigest:'bad'},{start:event.start+1},{end:event.end+1},{latest:event.latest+1},
   {duration:15},{dateTime:event.closesAt},{closesAt:event.dateTime}
  ])expect(scopedSummerEventAllowed(slot.id,{...event,...tampered})).toBe(false);
  expect(scopedSummerSnapshotAllowed(slot.id,event,undefined)).toBe(false);
  const incorrect=[...Array(25)].map((_,i)=>({id:String(i),standard:slot.standard}));
  const snapshot={scope:{...slot,revision:event.revision},endsAt:slot.end,digest:event.curriculumDigest,questions:incorrect};
  expect(scopedSummerSnapshotAllowed(slot.id,event,snapshot)).toBe(false);
 });
 it('hashes question content independent of Firestore key order but sensitive to order or answer changes',()=>{
  const a=[{id:'1',text:{en:'e',mr:'m'},correctAnswer:{en:'A',mr:'१'}},{id:'2',text:{en:'f',mr:'n'}}];
  const b=[{correctAnswer:{mr:'१',en:'A'},text:{mr:'m',en:'e'},id:'1'},{text:{mr:'n',en:'f'},id:'2'}];
  expect(canonicalQuestionsDigest(a)).toBe(canonicalQuestionsDigest(b));
  expect(canonicalQuestionsDigest([...a].reverse())).not.toBe(canonicalQuestionsDigest(a));
  expect(canonicalQuestionsDigest([{...a[0],correctAnswer:{en:'B',mr:'२'}},a[1]])).not.toBe(canonicalQuestionsDigest(a));
 });
});
