export const premiumFeatures = [
  {key:'weakness',en:'Smart Weakness Detection',mr:'कमकुवत विषयांची ओळख'},
  {key:'notebook',en:'Personal Mistake Notebook',mr:'वैयक्तिक चुका वही'},
  {key:'revision',en:'Smart Revision Tests',mr:'स्मार्ट उजळणी चाचण्या'},
  {key:'analytics',en:'Advanced Performance Analytics',mr:'प्रगत शैक्षणिक विश्लेषण'},
  {key:'parent',en:'Advanced Parent Dashboard',mr:'प्रगत पालक डॅशबोर्ड'},
  {key:'planner',en:'Personal Study Planner',mr:'वैयक्तिक अभ्यास नियोजन'},
  {key:'adaptive',en:'Adaptive Learning',mr:'प्रगतीनुसार अभ्यास'},
] as const;
export type Feature = typeof premiumFeatures[number]['key'];
export type PremiumFlags = Record<Feature,boolean>;
export const defaultPremiumFlags = Object.fromEntries(premiumFeatures.map(f=>[f.key,true])) as PremiumFlags;
export function premiumFlags(value:unknown):PremiumFlags{
  // Missing configuration enables the initial release; malformed saved values fail closed.
  if(value===undefined)return {...defaultPremiumFlags};
  const v=value as Partial<PremiumFlags>|null;
  return Object.fromEntries(premiumFeatures.map(f=>[f.key,v?.[f.key]===true])) as PremiumFlags;
}
export function validPremiumFlags(value:unknown): value is PremiumFlags{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===premiumFeatures.length&&premiumFeatures.every(f=>typeof (value as PremiumFlags)[f.key]==='boolean');
}
export function premiumAccess(student:any,parent:any,uid:string,now:number){
  const e=student?.mockTestEntitlement;
  return !!parent&&[parent.status,parent.accountStatus].every(v=>v===undefined||v==='Active'||v==='ACTIVE')&&
    student?.parentId===uid&&!student.archived&&e?.status==='ACTIVE'&&e.accessType==='PAID_SUBSCRIPTION'&&e.verifiedPaid===true&&
    typeof e.startsAt==='string'&&typeof e.expiresAt==='string'&&Date.parse(e.startsAt)<=now&&now<Date.parse(e.expiresAt);
}
export type Bilingual={en:string;mr:string};
export type Evidence={id:string;kind:'MockArena'|'QuizClash';subject:string;chapter?:Bilingual;standard:string;date:number;correct:number;total:number;seconds:number};
export type Mistake={id:string;subject:string;chapter?:Bilingual;text:Bilingual;options:{en:string[];mr:string[]};correctIndex:number;selectedIndex:number|null;date:number;difficulty:1|2|3};
export type Metric={label:string;correct:number;total:number;attempts:number;accuracy:number};
export function validEvidence(e:Evidence){
  return !!e.id&&Number.isFinite(e.date)&&e.date>0&&Number.isInteger(e.correct)&&Number.isInteger(e.total)&&e.total>0&&e.total<=100&&e.correct>=0&&e.correct<=e.total&&Number.isFinite(e.seconds)&&e.seconds>=0;
}
export function metrics(rows:Evidence[],key:(e:Evidence)=>string):Metric[]{
  const grouped=new Map<string,Metric>();
  for(const e of rows.filter(validEvidence)){
    const label=key(e);if(!label)continue;
    const m=grouped.get(label)??{label,correct:0,total:0,attempts:0,accuracy:0};
    m.correct+=e.correct;m.total+=e.total;m.attempts++;m.accuracy=Math.round(100*m.correct/m.total);
    grouped.set(label,m);
  }
  return [...grouped.values()].sort((a,b)=>a.accuracy-b.accuracy||a.label.localeCompare(b.label));
}
export function learningReport(rows:Evidence[],mistakes:Mistake[],flags:PremiumFlags,goals:any,limited:boolean){
  const unique=[...new Map(rows.filter(validEvidence).map(e=>[e.id,e])).values()].sort((a,b)=>b.date-a.date);
  const subjects=metrics(unique,e=>e.subject);
  const chapters=metrics(unique,e=>e.chapter?e.subject+' · '+e.chapter.en+' / '+e.chapter.mr:'');
  const overall=metrics(unique,()=> 'Overall')[0]??null;
  const target=Number.isFinite(goals?.targetAccuracy)?Math.max(1,Math.min(100,Math.round(goals.targetAccuracy))):80;
  const weekly=Number.isFinite(goals?.weeklyTests)?Math.max(1,Math.min(7,Math.round(goals.weeklyTests))):3;
  const focus=typeof goals?.focusSubject==='string'?goals.focusSubject.trim():'';
  const priorities=subjects.filter(m=>m.accuracy<target);
  const latest=unique.slice(0,10);
  const planSubjects=[...new Set([...(focus?[focus]:[]),...priorities.map(m=>m.label),...subjects.map(m=>m.label)])];
  const plan=Array.from({length:weekly},(_,i)=>({day:i+1,subject:planSubjects.length?planSubjects[i%planSubjects.length]:'',minutes:20,activity:i%3===2?'practice':'review'}));
  const distinct=[...new Map([...mistakes].sort((a,b)=>a.date-b.date).map(m=>[m.id,m])).values()].sort((a,b)=>b.date-a.date).slice(0,80);
  return {
    flags,limited,evidenceCount:unique.length,target,
    weaknesses:flags.weakness?priorities:null,chapters:flags.weakness?chapters:null,
    analytics:flags.analytics?{overall,subjects,latest,avgSeconds:unique.length?Math.round(unique.reduce((a,e)=>a+e.seconds,0)/unique.length):null}:null,
    parent:flags.parent?{overall,latest:latest.slice(0,5),belowTarget:priorities.length,weeklyGoal:weekly}:null,
    plan:flags.planner?plan:null,
    notebook:flags.notebook?distinct:null,practice:flags.revision||flags.adaptive?distinct:null,
  };
}
export type LearningReport=ReturnType<typeof learningReport>;
export function nextDifficulty(current:1|2|3,correct:boolean):1|2|3{
  return Math.max(1,Math.min(3,current+(correct?1:-1))) as 1|2|3;
}
export function nextPractice(pool:Mistake[],seen:string[],level:1|2|3):Mistake|null{
  return [...pool].filter(q=>!seen.includes(q.id)).sort((a,b)=>Math.abs(a.difficulty-level)-Math.abs(b.difficulty-level)||b.date-a.date||a.id.localeCompare(b.id))[0]??null;
}
