import type { Chapter } from './academic-v122';
import type { Question } from './question-bank';

type Source={
  id:string; testSetId:string; standard:string; subjectId:string; subject:string;
  chapters:Chapter[]; originalDate:string; completedAt:number; status:string; published:boolean;
  approval:string; revision:string; questionIds:string[];
};
type Candidate=Question & {sourceId:string; part:string; chapter:string; concept:string;
  verified:boolean; equivalent:boolean; independent:boolean};
type Scope={id:string;year:number;standard:string;start:number;subjects:string[];
  allocation?:Record<string,number>; revision:string};

export function freezeMixed(scope:Scope,history:Source[],bank:Candidate[],now:number){
  const from=Date.parse(scope.year+'-06-01T00:00:00+05:30');
  const until=Date.parse((scope.year+1)+'-04-01T00:00:00+05:30');
  if(!(scope.start>=from&&scope.start<until&&scope.start>now)||!scope.id||!scope.revision)
    throw Error('Invalid competition scope');
  const subjects=[...new Set(scope.subjects)].sort();
  if(subjects.length<2||subjects.length>25||subjects.includes('')) throw Error('Requires 2–25 distinct subjects');
  const sources=history.filter(s=>s.standard===scope.standard&&s.published&&s.status==='COMPLETED'&&
    Date.parse(s.originalDate)>=from&&Date.parse(s.originalDate)<=s.completedAt&&s.completedAt<=now&&
    s.completedAt<scope.start);
  for(const s of sources){
    if(!subjects.includes(s.subjectId)) throw Error('Unallocated subject '+s.subjectId);
    if(s.approval!=='APPROVED'||!s.testSetId||!s.id||!s.subject||!s.revision||!s.chapters.length||
      s.chapters.some(c=>!c.part||!c.number||!c.en||!c.mr||!c.concepts.length))
      throw Error('Incomplete or unapproved reference '+s.id);
  }
  const refs=new Map(sources.map(s=>[s.id,s]));
  if(refs.size!==sources.length) throw Error('Duplicate mock references');
  const used=new Set(history.flatMap(s=>s.questionIds));
  const stems=new Set<string>();
  const selected:string[]=[];
  for(const [i,subject] of subjects.entries()){
    if(!sources.some(s=>s.subjectId===subject)) throw Error('Missing completed mock for '+subject);
    const count=scope.allocation?scope.allocation[subject]:Math.floor(25/subjects.length)+Number(i<25%subjects.length);
    if(!Number.isInteger(count)||count<1||count>25) throw Error('Invalid allocation for '+subject);
    let found=0;
    for(const q of bank){
      const ref=refs.get(q.sourceId);
      if(!ref||ref.subjectId!==subject||!q.id||used.has(q.id)||!q.verified||!q.equivalent||!q.independent||
        !ref.chapters.some(c=>c.part===q.part&&c.number===q.chapter&&c.concepts.includes(q.concept))) continue;
      const keys=(['mr','en'] as const).map(lang=>q.text[lang].normalize().trim().toLowerCase());
      if(keys.some(k=>!k||stems.has(k))||(['mr','en'] as const).some(lang=>{
        const options=q.options[lang].map(o=>o.trim());
        return options.length!==4||options.includes('')||new Set(options).size!==4||!q.options[lang].includes(q.correctAnswer[lang]);
      })||q.options.en.indexOf(q.correctAnswer.en)!==q.options.mr.indexOf(q.correctAnswer.mr)) continue;
      used.add(q.id);
      keys.forEach(k=>stems.add(k));
      selected.push(q.id);
      if(++found===count) break;
    }
    if(found<count) throw Error(subject+' needs '+count+' verified questions, found '+found);
  }
  if(selected.length!==25) throw Error('Allocation must total 25');
  // Store a serialized snapshot so later edits cannot change the reviewed curriculum.
  return JSON.stringify({scope,frozenAt:now,references:sources.map(({questionIds,...ref})=>ref),questionIds:selected});
}
