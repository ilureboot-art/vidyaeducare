import {createHash} from 'node:crypto';
import {summer} from './season';
import {approvedSummerPins} from './summer-gk-pins';

type RecordData = FirebaseFirestore.DocumentData | undefined;
const sha256=/^[a-f0-9]{64}$/;
const slots=new Map([...summer(2027),...summer(2028)]
  .filter(x=>['4th','5th'].includes(x.standard)&&['GK_MOCK','GK_QUIZCLASH'].includes(x.competitionMode))
  .map(x=>[x.id,x]));

// Preserve the existing broad switches independently. The new switch alone can never open legacy events.
export function globalGKAdmission() {
  return process.env.ENABLE_GK_ADMISSION==='1'&&process.env.ENABLE_V122_QUIZ_ADMISSION==='1';
}

function canonical(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonical);
  if(value!==null&&typeof value==='object'){
    const record=value as Record<string,unknown>;
    return Object.fromEntries(Object.keys(record).sort().map(k=>[k,canonical(record[k])]));
  }
  return value;
}
export function canonicalQuestionsDigest(questions:unknown) {
  return createHash('sha256').update(JSON.stringify(canonical(questions))).digest('hex');
}

export function pinnedSummerEventValid(id:string,event:RecordData) {
  const pin=Object.hasOwn(approvedSummerPins,id)?approvedSummerPins[id]:undefined;
  const slot=slots.get(id);
  if(!pin||!slot||!event)return false;
  return event.id===id&&event.kind==='gk'&&event.standard===slot.standard&&
    event.competitionMode===slot.competitionMode&&event.accessCategory==='PAID'&&
    event.approval==='APPROVED'&&event.status==='PUBLISHED'&&event.published===true&&
    !event.cancelled&&event.revision===pin.revision&&event.frozenRevision===pin.revision&&
    typeof event.curriculumDigest==='string'&&sha256.test(event.curriculumDigest)&&
    event.start===slot.start&&event.end===slot.end&&event.latest===slot.latest&&event.duration===20&&
    event.dateTime===new Date(slot.start).toISOString()&&event.closesAt===new Date(slot.end).toISOString();
}

// Verify immutable ordered question material against its independently pinned canonical digest.
// Never serialize the snapshot to a student-facing response.
export function pinnedSummerSnapshotValid(id:string,event:RecordData,snapshot:RecordData) {
  if(!pinnedSummerEventValid(id,event)||!snapshot||!event)return false;
  const pin=approvedSummerPins[id], slot=slots.get(id)!;
  const scope=snapshot.scope;
  return scope?.id===id&&scope.standard===slot.standard&&scope.competitionMode===slot.competitionMode&&
    scope.start===slot.start&&scope.end===slot.end&&scope.latest===slot.latest&&scope.duration===20&&
    scope.revision===pin.revision&&snapshot.endsAt===slot.end&&snapshot.digest===event.curriculumDigest&&
    Array.isArray(snapshot.questions)&&snapshot.questions.length===25&&
    new Set(snapshot.questions.map(q=>q?.id)).size===25&&snapshot.questions.every(q=>q?.standard===slot.standard)&&
    canonicalQuestionsDigest(snapshot.questions)===pin.questionsDigest;
}

// The read-only integrity predicate must never itself authorize a student attempt.
export function scopedSummerEventAllowed(id:string,event:RecordData) {
  return process.env.ENABLE_V122_S45_SUMMER_GK_ADMISSION==='1'&&pinnedSummerEventValid(id,event);
}
export function scopedSummerSnapshotAllowed(id:string,event:RecordData,snapshot:RecordData) {
  return process.env.ENABLE_V122_S45_SUMMER_GK_ADMISSION==='1'&&pinnedSummerSnapshotValid(id,event,snapshot);
}
