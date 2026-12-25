import {createHash} from 'node:crypto';
import {validPair} from './academic-v122';
import {reviewChapters} from './chapter-review';
import type {TestSet} from './question-bank';
export type ReviewedBank=TestSet & {sourceCommit:string;reviewRef:string;sourceDigest?:string};
export type ExistingBank=TestSet & {sourceDigest?:string};
const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])):v;
export const sha=(value:unknown)=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export const normalizedStem=(s:string)=>s.normalize().trim().replace(/\s+/g,' ').toLowerCase();
const hex=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
export function buildAcademicBatch(banks:ReviewedBank[], existing:ExistingBank[]){
  if(!Array.isArray(banks)||!banks.length||banks.length>40)throw Error('Provide 1–40 reviewed sets');
  const stems=new Map<string,Set<string>>(),ids=new Map<string,Set<string>>();
  const remember=(map:Map<string,Set<string>>,k:string,id:string)=>{if(!k)return;const a=map.get(k)??new Set<string>();a.add(id);map.set(k,a);};
  for(const set of existing){
    for(const q of set.questions??[]){
      if(!q)continue;
      if(typeof q.id==='string')remember(ids,q.id,set.id);
      for(const l of ['en','mr'] as const)if(typeof q.text?.[l]==='string')remember(stems,normalizedStem(q.text[l]),set.id);
    }
  }
  const byId=new Map(existing.map(s=>[s.id,s]));
  const selectedIds=new Set<string>(),selectedStems=new Set<string>(),selectedQuestionIds=new Set<string>();
  const planned=banks.map(bank=>{
    if(!bank||bank.board!=='SSC'||!['4th','5th'].includes(bank.standard)||!['Maths I','EVS - Nagrik shastra','EVS - Nagrik shastra ','EVS'].includes(bank.subject)||
      bank.accessCategory!=='PAID'||!['Marathi','English','Semi-English'].includes(bank.medium??'')||
      !hex.test(bank.sourceCommit)||!hex.test(bank.reviewRef)||!bank.name?.trim()||bank.name.length>180)throw Error('Invalid reviewed bank identity');
    if(!Array.isArray(bank.questions)||bank.questions.length!==25||bank.questions.some(q=>!validPair(q)||!/^[-\w]{1,150}$/.test(q.id)||['en','mr'].some(l=>[q.text[l as 'en'|'mr'],...q.options[l as 'en'|'mr']].some(v=>v.length>2000))))throw Error('Expected 25 complete reviewed bilingual questions');
    const metadata=reviewChapters(bank,bank.setNumber,bank.chapters);
    const questions=bank.questions.map(q=>({id:q.id,text:{en:q.text.en,mr:q.text.mr},options:{en:[...q.options.en],mr:[...q.options.mr]},correctAnswer:{en:q.correctAnswer.en,mr:q.correctAnswer.mr}}));
    const keyContent={board:bank.board,standard:bank.standard,subject:bank.subject,name:bank.name,medium:bank.medium,accessCategory:bank.accessCategory,...metadata,questions,sourceCommit:bank.sourceCommit,reviewRef:bank.reviewRef};
    const sourceDigest=sha(keyContent),id='ACAD_'+sourceDigest;
    if(selectedIds.has(id))throw Error('Repeated set in manifest');selectedIds.add(id);
    const prior=byId.get(id);
    if(prior){
      const {approval,academicRevision}=prior;
      const liveDigest=sha({board:prior.board,standard:prior.standard,subject:prior.subject,name:prior.name,medium:prior.medium,accessCategory:prior.accessCategory,setNumber:prior.setNumber,chapters:prior.chapters,questions:prior.questions,sourceCommit:(prior as ReviewedBank).sourceCommit,reviewRef:(prior as ReviewedBank).reviewRef});
      if(prior.sourceDigest!==sourceDigest||liveDigest!==sourceDigest||approval!=='APPROVED'||!academicRevision)throw Error('Existing ID has changed; refresh and review '+id);
    }
    const collisions=new Set<string>();
    for(const q of questions){
      if(selectedQuestionIds.has(q.id))throw Error('Question ID repeats in manifest');selectedQuestionIds.add(q.id);
      for(const found of ids.get(q.id)??[])if(found!==id)collisions.add(found);
      for(const l of ['en','mr'] as const){
        const stem=normalizedStem(q.text[l]);
        if(selectedStems.has(stem))throw Error('Question text repeats in manifest');selectedStems.add(stem);
        for(const found of stems.get(stem)??[])if(found!==id)collisions.add(found);
      }
    }
    return {id,sourceDigest,bank:{...keyContent,id,sourceDigest},status:prior?'EXISTS':collisions.size?'HOLD':'CREATE',collisions:[...collisions].sort()} as const;
  });
  return planned;
}
