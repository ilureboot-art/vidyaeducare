export type MeritRow={studentId:string;score:number;durationMs:number;verifiedPaid:boolean;finalized:boolean;valid:boolean};
export function academicMeritRanking(rows:readonly MeritRow[]){
 const seen=new Set<string>();
 for(const r of rows){
 if(!r.studentId.trim()||seen.has(r.studentId)||!Number.isInteger(r.score)||r.score<0||r.score>25||!Number.isInteger(r.durationMs)||r.durationMs<0||r.durationMs>900000)throw Error('Invalid ranking evidence');
 seen.add(r.studentId);
 }
 const sorted=rows.filter(r=>r.verifiedPaid===true&&r.finalized===true&&r.valid===true&&r.score>20).sort((a,b)=>b.score-a.score||a.durationMs-b.durationMs||a.studentId.localeCompare(b.studentId));
 const tie=sorted.slice(0,5).some((r,i)=>r.score===sorted[i+1]?.score&&r.durationMs===sorted[i+1]?.durationMs);
 return {status:tie?'REVIEW_REQUIRED' as const:'READY' as const,winners:tie?[]:sorted.slice(0,5).map((r,i)=>({studentId:r.studentId,score:r.score,durationMs:r.durationMs,rank:i+1}))};
}
