type Result={studentId:string;parentId:string;standard:number;access:string;medium?:string;parentSubjectId?:string;scheduledAt:string;score:number;max:number;responses:{chapterId?:string|null;topicId?:string|null;conceptId?:string|null;outcome:string}[]};
type Counts={correct:number;incorrect:number;unanswered:number;total:number};
export function academicPerformanceReport(rows:readonly Result[],studentId:string,parentId:string,startYear:number){
 if(!Number.isInteger(startYear)||startYear<2000||startYear>9998)throw Error('Invalid academic year');
 const groups=new Map<string,{dimension:string;scope:string[];counts:Counts}>();
 let tests=0;
 const add=(dimension:string,scope:string[],outcome:string)=>{
 const key=JSON.stringify([dimension,...scope]);
 const row=groups.get(key)??{dimension,scope,counts:{correct:0,incorrect:0,unanswered:0,total:0}};
 if(outcome==='correct')row.counts.correct++;else if(outcome==='incorrect')row.counts.incorrect++;else if(outcome==='unanswered')row.counts.unanswered++;else throw Error('Invalid outcome');
 row.counts.total++;groups.set(key,row);
 };
 for(const r of rows){
 if(r.studentId!==studentId||r.parentId!==parentId)throw Error('Result ownership mismatch');
 const date=new Date(r.scheduledAt);if(!Number.isFinite(date.getTime()))throw Error('Invalid result date');
 const month=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(date);
 const y=Number(month.find(p=>p.type==='year')?.value),m=Number(month.find(p=>p.type==='month')?.value);
 if(!((y===startYear&&m>=6)||(y===startYear+1&&m<=3)))continue;
 if(!Number.isInteger(r.standard)||r.standard<4||r.standard>10||!['FREE','PAID'].includes(r.access)||!Array.isArray(r.responses)||r.responses.length!==r.max||r.responses.filter(q=>q.outcome==='correct').length!==r.score)throw Error('Invalid result evidence');
 tests++;
 const base=[String(r.standard),r.medium??'UNMAPPED',r.access],subject=r.parentSubjectId??'UNMAPPED';
 for(const q of r.responses){
 add('annual',base,q.outcome);add('monthly',[...base,`${y}-${String(m).padStart(2,'0')}`],q.outcome);
 add('subject',[...base,subject],q.outcome);
 add('chapter',[...base,subject,q.chapterId??'UNMAPPED'],q.outcome);
 add('topic',[...base,subject,q.chapterId??'UNMAPPED',q.topicId??'UNMAPPED'],q.outcome);
 add('concept',[...base,subject,q.chapterId??'UNMAPPED',q.topicId??'UNMAPPED',q.conceptId??'UNMAPPED'],q.outcome);
 }
 }
 return {startYear,tests,groups:[...groups.values()].map(r=>({...r,percentage:r.counts.correct*100/r.counts.total})).sort((a,b)=>JSON.stringify([a.dimension,a.scope]).localeCompare(JSON.stringify([b.dimension,b.scope])))};
}
