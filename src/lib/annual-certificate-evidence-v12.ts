import {annualRecognitionPreview,type AnnualMeritRow} from './mockarena-annual-recognition-v12';
export type AnnualMonthEvidence={month:string;revision:string;blockers:readonly string[];participants:readonly (AnnualMeritRow&{reason:string|null})[]};
export function annualCertificateEvidence(startYear:number,standard:number,months:readonly AnnualMonthEvidence[],revision:string,now=Date.now()){
 if(!Number.isInteger(startYear)||startYear<2000||startYear>2098||!Number.isInteger(standard)||standard<4||standard>10)throw Error('Invalid annual scope');
 const expected=Array.from({length:10},(_,i)=>String(startYear+Math.floor((i+5)/12))+'-'+String((i+5)%12+1).padStart(2,'0'));
 if(months.length!==10||months.some((m,i)=>m.month!==expected[i]||!m.revision.trim()))throw Error('Ten verified months required');
 const totals=new Map<string,AnnualMeritRow&{months:number}>();
 const blockers=months.flatMap(m=>m.blockers.filter(b=>b!=='Highest percentage and total duration are identical.').map(b=>m.month+': '+b));
 for(const m of months){
 const seen=new Set<string>();
 for(const r of m.participants){
 if(!r.studentId.trim()||seen.has(r.studentId)||![r.score,r.max,r.durationMs,r.requiredCount,r.completedCount].every(Number.isSafeInteger)||r.requiredCount<0||r.completedCount<0||r.completedCount>r.requiredCount||r.max!==r.completedCount*25||r.score<0||r.score>r.max||r.durationMs<0||r.durationMs>r.completedCount*900000)throw Error('Invalid monthly evidence');
 seen.add(r.studentId);
 const t=totals.get(r.studentId)??{studentId:r.studentId,score:0,max:0,durationMs:0,requiredCount:0,completedCount:0,eligible:true,months:0};
 t.score+=r.score;t.max+=r.max;t.durationMs+=r.durationMs;t.requiredCount+=r.requiredCount;t.completedCount+=r.completedCount;t.months++;
 t.eligible=t.eligible&&r.requiredCount>0&&r.completedCount===r.requiredCount&&(r.reason===null||r.reason==='SCORE_NOT_ABOVE_80');
 totals.set(r.studentId,t);
 }
 }
 const participants=[...totals.values()].filter(r=>r.months===10&&r.eligible);
 const preview=annualRecognitionPreview({startYear,standard,revision,yearClosed:now>=Date.parse(String(startYear+1)+'-04-01T00:15:00+05:30'),requirementsVerified:true,blockers,participants});
 return {...preview,championPolicyStatus:'APPROVED' as const};
}
