export type MonthlyMeritRow={studentId:string;score:number;max:number;durationMs:number;requiredCount:number;completedCount:number;eligible:boolean};
export function monthlyTopperPreview(input:{month:string;standard:number;revision:string;rosterVerified:boolean;monthClosed:boolean;blockers:readonly string[];participants:readonly MonthlyMeritRow[]}){
 if(!/^20\d{2}-(0[1236789]|1[012])$/.test(input.month)||!Number.isInteger(input.standard)||input.standard<4||input.standard>10||!input.revision.trim())throw Error('Invalid monthly scope');
 const seen=new Set<string>();
 for(const r of input.participants){
  if(!r.studentId.trim()||seen.has(r.studentId)||![r.score,r.max,r.durationMs,r.requiredCount,r.completedCount].every(Number.isSafeInteger)||r.requiredCount<0||r.completedCount<0||r.completedCount>r.requiredCount||r.max!==r.completedCount*25||r.score<0||r.score>r.max||r.durationMs<0||r.durationMs>r.completedCount*900000)throw Error('Invalid monthly participant');
  seen.add(r.studentId);
 }
 const candidates=input.participants.filter(r=>r.eligible&&r.requiredCount>0&&r.completedCount===r.requiredCount&&BigInt(r.score)*BigInt(5)>BigInt(r.max)*BigInt(4));
 const compare=(a:MonthlyMeritRow,b:MonthlyMeritRow)=>{const diff=BigInt(b.score)*BigInt(a.max)-BigInt(a.score)*BigInt(b.max);return diff>BigInt(0)?1:diff<BigInt(0)?-1:a.durationMs-b.durationMs;};
 candidates.sort(compare);
 const blockers=[...input.blockers];
 if(!input.rosterVerified)blockers.push('ROSTER_NOT_VERIFIED');
 if(!input.monthClosed)blockers.push('MONTH_NOT_CLOSED');
 if(candidates.length>1&&compare(candidates[0],candidates[1])===0)blockers.push('EXACT_TIE_REVIEW');
 const winner=blockers.length===0?candidates[0]??null:null;
 return {month:input.month,standard:input.standard,revision:input.revision,blockers:[...new Set(blockers)],winner,
 certificateCandidate:winner?{type:'MONTHLY_TOPPER' as const,key:JSON.stringify(['MONTHLY_TOPPER',input.month,input.standard,winner.studentId]),studentId:winner.studentId}:null,
 monetaryValuePaise:0,redeemable:false,certificateIssued:false} as const;
}
