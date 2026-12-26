import {createHash} from 'node:crypto';
import {S6_SOURCE,S6_SCOPE,s6BankId,s6Revision,type S6Variant} from './s6-english-scope';
import type {MockQuestion} from './mock-runtime-security';
export type S6InputQuestion={id:string;text:string;options:string[];correctIndex:number;chapter:string;title:string;concept:string};
const clean=(x:unknown):x is string=>typeof x==='string'&&!!x.trim()&&x.length<=2000;
const reviewHex=/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
export const contentDigest=(q:readonly S6InputQuestion[])=>createHash('sha256').update(JSON.stringify(q.map(x=>[x.id,x.text,x.options,x.correctIndex]))).digest('hex');
export const mappingDigest=(q:readonly S6InputQuestion[])=>createHash('sha256').update(JSON.stringify(q.map(x=>[x.id,x.chapter,x.title,x.concept]))).digest('hex');
export function exactS6Questions(variant:S6Variant,questions:unknown):questions is S6InputQuestion[]{
 if(!Array.isArray(questions)||questions.length!==25)return false;
 if(!questions.every((q,i)=>q&&q.id===`S6-${variant.code}-20270103-Q${String(i+1).padStart(2,'0')}`&&clean(q.text)&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(clean)&&
    new Set(q.options).size===4&&clean(q.concept)&&variant.chapters.some(c=>c.number===q.chapter&&c.en===q.title)&&Number.isInteger(q.correctIndex)&&q.correctIndex>=0&&q.correctIndex<4))return false;
 return contentDigest(questions)===variant.digest&&mappingDigest(questions)===variant.mappingDigest;
}
/** Mirror English into the runtime's legacy bilingual wire shape. It is not
 * labelled bilingual: metadata explicitly forces an English-only presentation.
 */
export function makeS6Bank(v:S6Variant,q:unknown,reviewRef:unknown){
 if(!exactS6Questions(v,q)||typeof reviewRef!=='string'||!reviewHex.test(reviewRef))throw Error('Exact reviewed English content required');
 const questionConcepts=q.map(x=>({id:x.id,chapter:x.chapter,title:x.title,concept:x.concept}));
 const questions:MockQuestion[]=q.map(x=>({id:x.id,text:{en:x.text,mr:x.text},options:{en:x.options,mr:[...x.options]},correctAnswer:{en:x.options[x.correctIndex],mr:x.options[x.correctIndex]}}));
 return {id:s6BankId(v),academicRevision:s6Revision(v),sourceDigest:v.digest,mappingDigest:v.mappingDigest,sourceCommit:S6_SOURCE,reviewRef,approval:'APPROVED',board:'SSC',standard:'6th',subject:'English',name:v.code+' Unit 3 English Mock',medium:v.medium,accessCategory:'FREE',setNumber:'20270103',chapters:v.chapters.map(c=>({...c,concepts:[...new Set(q.filter(x=>x.chapter===c.number).map(x=>x.concept))]})),questions,questionConcepts,contentLanguage:'en',sharedAcademicScope:S6_SCOPE};
}
export type S6Bank=ReturnType<typeof makeS6Bank>;
export function exactS6Bank(v:S6Variant,b:unknown):b is S6Bank{
 try{
  if(!b||typeof b!=='object')return false;
  const bank=b as S6Bank;
  if(!Array.isArray(bank.questions)||!Array.isArray(bank.questionConcepts)||bank.questionConcepts.length!==25)return false;
  const q=bank.questions.map((q,i)=>({id:q.id,text:q.text.en,options:q.options.en,correctIndex:q.options.en.indexOf(q.correctAnswer.en),chapter:bank.questionConcepts[i]?.chapter,title:bank.questionConcepts[i]?.title,concept:bank.questionConcepts[i]?.concept}));
  const expected=makeS6Bank(v,q,bank.reviewRef);
  const canon=(obj:unknown):unknown=>Array.isArray(obj)?obj.map(canon):obj&&typeof obj==='object'?Object.fromEntries(Object.entries(obj).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canon(v)])):obj;
  return Object.keys(expected).every(k=>JSON.stringify(canon(bank[k as keyof S6Bank]))===JSON.stringify(canon(expected[k as keyof S6Bank])));
 }catch{return false;}
}
export function exactS6Audit(b:S6Bank,a:unknown){
 if(!a||typeof a!=='object')return false;
 const audit=a as Record<string,unknown>;
 return audit.action==='approve_s6_english_mock'&&audit.entityId===b.id&&audit.sourceDigest===b.sourceDigest&&audit.sourceCommit===S6_SOURCE&&
  audit.reviewRef===b.reviewRef&&audit.mappingDigest===b.mappingDigest&&audit.academicReviewAttested===true&&typeof audit.actorUid==='string'&&!!audit.actorUid&&
  JSON.stringify(audit.questionIds)===JSON.stringify(b.questions.map(q=>q.id));
}
export const normalizedS6Stem=(s:string)=>s.normalize().trim().replace(/\s+/g,' ').toLowerCase();
