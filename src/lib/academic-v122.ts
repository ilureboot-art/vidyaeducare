import { istParts, parseIstDateTime } from './bulk-test-schedule';
import type { TestSet } from './question-bank';

export type Chapter = { part:string; number:string; en:string; mr:string; concepts:string[] };
export function chapterTitle(test:{testSetName:string; chapters?:Chapter[]}, medium='both'){
  return [test.testSetName,...(test.chapters??[]).map(c=>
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
type EventRow={id:string;kind:'mock'|'quiz';standard:string;board?:string;subject?:string;
  testSetId?:string;dateTime:string;duration:number;status?:string;activeAttempts?:number;closesAt?:string};

export function inventory(year:number,sets:Bank[],events:EventRow[],protectedIds:Set<string>,now:number){
  const slots=calendar(year);
  const counts=new Map<string,number>();
  for(const set of sets) for(const q of set.questions??[]) counts.set(q.id,(counts.get(q.id)??0)+1);
  const registry=sets.map(s=>({id:s.id,name:s.name,standard:s.standard,subject:s.subject,board:s.board,
    approval:s.approval??'UNKNOWN',chapters:s.chapters??[],questionCount:s.questions?.length??0,
    duplicateIds:(s.questions??[]).filter(q=>counts.get(q.id)!>1).map(q=>q.id)}));
  const byId=new Map(registry.map(s=>[s.id,s]));
  const used=new Set<string>();
  const manifest=[...events].sort((a,b)=>Date.parse(a.dateTime)-Date.parse(b.dateTime)||a.id.localeCompare(b.id)).map(e=>{
    const set=e.kind==='mock'?byId.get(e.testSetId??''):undefined;
    const start=Date.parse(e.dateTime);
    const month=Number.isFinite(start)?istParts(new Date(start)).date.slice(0,7):'';
    const group=JSON.stringify([e.kind,e.standard,e.kind==='mock'?e.board:null,e.kind==='mock'?e.subject:null]);
    const reasons:string[]=[];
    const preserved=start<=now||protectedIds.has(e.kind+'/'+e.id)||!!e.activeAttempts||
      ['ACTIVE','COMPLETED','CANCELLED','FINALIZED'].includes(String(e.status).toUpperCase());
    const candidates=slots.filter(s=>s.kind===e.kind&&s.date.startsWith(month)&&Date.parse(s.start)>now);
    const slot=preserved||!month?undefined:candidates.find(s=>!used.has(group+s.date));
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
        if(set.questionCount!==25||set.duplicateIds.length) reasons.push('Requires 25 unique questions');
      }
      if(!e.closesAt||!slot||!(Date.parse(e.closesAt)>=Date.parse(slot.start)+1200000)) reasons.push('Admin must confirm availability window');
    } else reasons.push('Requires frozen mixed curriculum and verified independent bank');
    return {id:e.id,kind:e.kind,standard:e.standard,subject:e.subject,testSetId:e.testSetId,
      previousStart:e.dateTime,previousMinutes:e.duration,questionCount:set?.questionCount,approval:set?.approval,
      chapters:set?.chapters,proposal:slot??null,status:preserved?'PRESERVE':reasons.length?'BLOCKED':'REVIEW',reasons};
  });
  return {dryRun:true,year,asOf:new Date(now).toISOString(),slots,registry,manifest,
    pending:['Student impact','Active attempt verification','Window conflicts','Semantic duplicates','Release approval']};
}
