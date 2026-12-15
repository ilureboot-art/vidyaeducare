import { istParts, parseIstDateTime } from './bulk-test-schedule';
import type { TestSet } from './question-bank';

export type Chapter = { part:string; number:string; en:string; mr:string; concepts:string[] };
export function chapterTitle(test:{testSetName:string; chapters?:Chapter[];setNumber?:string;subject?:string;accessCategory?:string}, medium='both'){
  return [test.testSetName,...(test.setNumber?[test.subject,'Set '+test.setNumber,test.accessCategory].filter(Boolean):[]),...(test.chapters??[]).map(c=>
    [c.part,c.number,medium==='Marathi'?c.mr:medium==='English'?c.en:[c.en,c.mr].join(' / ')].join(' ')
  )].join(' · ');
}

export function calendar(year:number){
  if(!Number.isInteger(year)||year<2000||year>2099) throw Error('Invalid academic year');
  return Array.from({length:40},(_,i)=>{
    const month=5+Math.floor(i/4);
    const day=1+(7-new Date(Date.UTC(year,month,1)).getUTCDay())%7+7*(i%4);
    const date=new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
    return {date,kind:i%2?'quiz':'mock',start:parseIstDateTime(date,'11:00')!,
      close:i%2?parseIstDateTime(date,'12:00'):null,
      lastEntry:i%2?parseIstDateTime(date,'11:40'):null,durationSeconds:1200,questions:25,maxMarks:25};
  });
}

type Bank=TestSet & {approval?:string;chapters?:Chapter[]};
type Cohort = {standard?:string;board?:string;subjects?:string[];archived?:boolean};
export function validPair(q:TestSet['questions'][number]){
  if(!q?.id?.trim?.()) return false;
  for(const lang of ['mr','en'] as const){
    const options=q.options?.[lang];
    if(!q.text?.[lang]?.trim?.()||!Array.isArray(options)||options.length!==4||
      options.some(o=>typeof o!=='string'||!o.trim())||
      new Set(options.map(o=>o.trim().normalize().toLowerCase())).size!==4||
      !options.includes(q.correctAnswer?.[lang])) return false;
  }
  return q.options.en.indexOf(q.correctAnswer.en)===q.options.mr.indexOf(q.correctAnswer.mr);
}
type EventRow={id:string;kind:'mock'|'quiz';standard:string;board?:string;subject?:string;
  testSetId?:string;dateTime:string;duration:number;status?:string;activeAttempts?:number;closesAt?:string};

export function inventory(year:number,sets:Bank[],events:EventRow[],protectedIds:Set<string>,now:number,cohort?:Cohort[]){
  const slots=calendar(year);
  sets=sets.map(set=>({...set,questions:Array.isArray(set.questions)?set.questions.filter(Boolean):[],
    chapters:Array.isArray(set.chapters)?set.chapters.filter(Boolean):[]}));
  const stems=new Map<string,number>();
  const keys=(q:TestSet['questions'][number])=>(['mr','en'] as const).map(lang=>
    lang+'|'+String(q.text?.[lang]??'').normalize().trim().toLowerCase().replace(/\s+/g,' '));
  for(const set of sets) for(const q of set.questions) for(const key of keys(q))
    stems.set(key,(stems.get(key)??0)+1);
  const counts=new Map<string,number>();
  for(const set of sets) for(const q of set.questions??[]) counts.set(q.id,(counts.get(q.id)??0)+1);
  const registry=sets.map(s=>({id:s.id,name:s.name,standard:s.standard,subject:s.subject,board:s.board,
    approval:s.approval??'UNKNOWN',chapters:s.chapters??[],questionCount:s.questions?.length??0,
    questionIds:s.questions.map(q=>q.id),
    invalidPairs:s.questions.flatMap((q,i)=>validPair(q)?[]:[i+1]),
    repeatedStems:s.questions.filter(q=>keys(q).some(k=>stems.get(k)!>1)).map(q=>q.id),
    duplicateIds:(s.questions??[]).filter(q=>counts.get(q.id)!>1).map(q=>q.id)}));
  const byId=new Map(registry.map(s=>[s.id,s]));
  const used=new Set<string>();
  const groupOf=(e:EventRow)=>JSON.stringify([e.kind,e.standard,e.kind==='mock'?e.board:null,e.kind==='mock'?e.subject:null]);
  const statusOf=(e:EventRow)=>String(e.status??'').toUpperCase();
  const preserve=(e:EventRow)=>Date.parse(e.dateTime)<=now||protectedIds.has(e.kind+'/'+e.id)||!!e.activeAttempts||
    ['ACTIVE','IN_PROGRESS','COMPLETED','CANCELLED','CANCELED','FINALIZED'].includes(statusOf(e));
  const reserved=new Map<string,string[]>();
  for(const e of events){
    if(!Number.isFinite(Date.parse(e.dateTime))) continue;
    const date=istParts(new Date(e.dateTime)).date;
    const key=groupOf(e)+date;
    if(preserve(e)) used.add(key);
    else if(slots.some(s=>s.kind===e.kind&&s.date===date))
      reserved.set(key,[...(reserved.get(key)??[]),e.id]);
  }
  const manifest=[...events].sort((a,b)=>Date.parse(a.dateTime)-Date.parse(b.dateTime)||a.id.localeCompare(b.id)).map(e=>{
    const set=e.kind==='mock'?byId.get(e.testSetId??''):undefined;
    const start=Date.parse(e.dateTime);
    const month=Number.isFinite(start)?istParts(new Date(start)).date.slice(0,7):'';
    const group=groupOf(e);
    const reasons:string[]=[];
    const preserved=preserve(e);
    const candidates=slots.filter(s=>s.kind===e.kind&&s.date.startsWith(month)&&Date.parse(s.start)>now);
    const exact=candidates.find(s=>reserved.get(group+s.date)?.includes(e.id));
    if(exact&&(reserved.get(group+exact.date)!.length>1||used.has(group+exact.date)))
      reasons.push('Duplicate or protected Sunday slot');
    const slot=preserved||!month?undefined:exact&&!used.has(group+exact.date)?exact:
      candidates.find(s=>!used.has(group+s.date)&&!reserved.has(group+s.date));
    if(slot) used.add(group+slot.date);
    if(!month) reasons.push('Invalid original date');
    if(!preserved&&!slot) reasons.push('No remaining Sunday in this academic month');
    if(!e.standard) reasons.push('Missing standard');
    if(e.kind==='mock'){
      if(!set) reasons.push('Missing test set');
      else {
        if(set.standard!==e.standard||set.subject!==e.subject||set.board!==e.board) reasons.push('Set identity mismatch');
        if(set.approval!=='APPROVED') reasons.push('Academic approval unverified');
        if(!set.chapters.length||set.chapters.some(c=>!c.number||!c.en||!c.mr||!c.part)) reasons.push('Incomplete chapters');
        if(set.invalidPairs.length) reasons.push('Invalid bilingual pairs at positions '+set.invalidPairs.join(', '));
        if(set.repeatedStems.length) reasons.push('Repeated question text requires review');
        if(set.questionCount!==25||set.duplicateIds.length) reasons.push('Requires 25 unique questions');
      }
      if(!e.closesAt||!slot||!(Date.parse(e.closesAt)>=Date.parse(slot.start)+1200000)) reasons.push('Admin must confirm availability window');
    } else reasons.push('Requires frozen mixed curriculum and verified independent bank');
    const matching=cohort?.filter(c=>!c.archived&&c.standard===e.standard&&
      (e.kind==='quiz'||c.board===e.board));
    const affected=matching?.filter(c=>e.kind==='quiz'||!c.subjects?.length||c.subjects.includes(e.subject??''));
    const ends=e.closesAt?Date.parse(e.closesAt):start+e.duration*60000;
    const phase=!month?'UNKNOWN':start>now?'FUTURE':ends>now?'ACTIVE_WINDOW':'PAST';
    return {phase,recordStatus:e.status??'UNKNOWN',potentialStudentCount:affected?.length??null,id:e.id,kind:e.kind,standard:e.standard,subject:e.subject,testSetId:e.testSetId,
      previousStart:e.dateTime,previousMinutes:e.duration,questionCount:set?.questionCount,approval:set?.approval,
      chapters:set?.chapters,proposal:slot??null,status:preserved?'PRESERVE':reasons.length?'BLOCKED':'REVIEW',reasons};
  });
  const windows=new Map<string,string[]>();
  for(const row of manifest){
    if(!row.proposal) continue;
    const key=JSON.stringify([row.standard,row.proposal.start]);
    windows.set(key,[...(windows.get(key)??[]),row.id]);
  }
  const simultaneousStarts=[...windows.values()].filter(ids=>ids.length>1);
  return {simultaneousStarts,dryRun:true,year,asOf:new Date(now).toISOString(),slots,registry,manifest,
    pending:['Confirm individual eligibility and participant overlap','Active attempt verification','Window conflicts','Semantic duplicates','Release approval']};
}

/** Expand an explicitly ordered, approved annual allocation. Reserve inventory stays unselected. */
export function annualMockRows(year:number,sets:TestSet[],time='11:00'){
  const slots=calendar(year).filter(s=>s.kind==='mock');
  const first=sets[0];
  if(sets.length!==20||new Set(sets.map(s=>s.id)).size!==20) throw Error('Select exactly 20 distinct test sets in delivery order');
  const registry=inventory(year,sets,[],new Set(),0).registry;
  return sets.map((s,i)=>{
    const record=registry[i];
    if(!s.id||!s.name||!s.subject||!s.standard||!s.board||s.standard!==first.standard||s.board!==first.board||s.subject!==first.subject)
      throw Error('Select a single board, standard and subject');
    if(s.approval!=='APPROVED'||!s.setNumber||!['FREE','PAID'].includes(s.accessCategory??'')||
      !record.chapters.length||record.chapters.some(c=>!c.en||!c.mr||!c.number||!c.part))
      throw Error(s.id+' requires approval, set number, access category and chapter labels');
    if(record.questionCount!==25||record.invalidPairs.length||record.duplicateIds.length||record.repeatedStems.length)
      throw Error(s.id+' requires 25 valid bilingual pairs unique across the annual allocation');
    const date=slots[i].date;
    if(!parseIstDateTime(date,time)) throw Error('Invalid IST start');
    return {test_set_id:s.id,test_set_name:s.name,standard:s.standard,subject_name:s.subject,date,time,duration_minutes:'20'};
  });
}
