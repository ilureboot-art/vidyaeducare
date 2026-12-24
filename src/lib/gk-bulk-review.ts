import {validPair} from '@/lib/academic-v122';
import {summer,gkRequiresAcademicSubscription} from '@/lib/season';
export type GKQuestion={id:string;standard:string;text:{en:string;mr:string};options:{en:string[];mr:string[]};correctAnswer:{en:string;mr:string};explanation:{en:string;mr:string};source:string;category:string;difficulty:string;semanticId:string};
type Event={id:string;year:number;competitionMode:string;accessCategory:'FREE'|'PAID';ids:string[]};
export type GKBundle={schema:'vidya-gk-publish-v1';questions:GKQuestion[];events:Event[]};
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu,'');
const nonempty=(v:unknown)=>typeof v==='string'&&v.trim().length>0;
export function validateGKBundle(raw:unknown,now=Date.now()):GKBundle{
 const b=raw as GKBundle;
 if(!b||b.schema!=='vidya-gk-publish-v1'||!Array.isArray(b.questions)||!Array.isArray(b.events)||
    b.questions.length<25||b.questions.length>1000||!b.events.length||b.events.length>40)throw Error('Invalid private review bundle');
 const questions=new Map<string,GKQuestion>(),unique=[new Set<string>(),new Set<string>(),new Set<string>()];
 for(const q of b.questions){
  if(!q||!validPair(q)||!/^[a-zA-Z0-9_-]{1,100}$/.test(q.id)||!/^([4-9]|1[012])th$/.test(q.standard)||
      ![q.category,q.difficulty,q.source,q.semanticId,q.explanation?.en,q.explanation?.mr].every(nonempty)||questions.has(q.id))throw Error('Invalid question '+q?.id);
  const values=[q.text.en,q.text.mr,q.semanticId].map(norm);
  for(let i=0;i<values.length;i++){if(!values[i]||unique[i].has(values[i]))throw Error('Duplicate question '+q.id);unique[i].add(values[i]);}
  questions.set(q.id,q);
 }
 const eventIds=new Set<string>(),allocated=new Set<string>();
 for(const e of b.events){
  const slot=summer(e.year).find(s=>s.id===e.id);
  if(!slot||slot.start<=now||e.competitionMode!==slot.competitionMode||!['FREE','PAID'].includes(e.accessCategory)||
      gkRequiresAcademicSubscription(slot)&&e.accessCategory!=='PAID'||
      eventIds.has(e.id)||!Array.isArray(e.ids)||e.ids.length!==25)throw Error('Invalid future event '+e.id);
  for(const id of e.ids){
   if(allocated.has(id)||questions.get(id)?.standard!==slot.standard)throw Error('Duplicate or mismatched allocation '+id);
   allocated.add(id);
  }
  eventIds.add(e.id);
 }
 if(allocated.size!==questions.size)throw Error('Every reviewed question must have exactly one allocated event');
 return b;
}
