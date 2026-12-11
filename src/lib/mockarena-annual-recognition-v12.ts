export type AnnualMeritRow={studentId:string;score:number;max:number;durationMs:number;requiredCount:number;completedCount:number;eligible:boolean};
export function annualRecognitionPreview(input:{startYear:number;standard:number;revision:string;yearClosed:boolean;requirementsVerified:boolean;blockers:readonly string[];participants:readonly AnnualMeritRow[]}){
 if(!Number.isInteger(input.startYear)||input.startYear<2000||input.startYear>9998||!Number.isInteger(input.standard)||input.standard<4||input.standard>10||!input.revision.trim())throw Error('Invalid annual scope');
 const seen=new Set<string>();
 for(const r of input.participants){
 if(!r.studentId.trim()||seen.has(r.studentId)||![r.score,r.max,r.durationMs,r.requiredCount,r.completedCount].every(Number.isSafeInteger)||r.requiredCount<0||r.completedCount<0||r.completedCount>r.requiredCount||r.max!==r.completedCount*25||r.score<0||r.score>r.max||r.durationMs<0||r.durationMs>r.completedCount*900000)throw Error('Invalid annual participant');
 seen.add(r.studentId);
 }
 const blockers=[...input.blockers];
 if(!input.yearClosed)blockers.push('YEAR_NOT_CLOSED');
 if(!input.requirementsVerified)blockers.push('REQUIREMENTS_NOT_VERIFIED');
 const completed=input.participants.filter(r=>r.requiredCount>0&&r.completedCount===r.requiredCount);
 const ranked=completed.filter(r=>r.eligible&&BigInt(r.score)*BigInt(5)>BigInt(r.max)*BigInt(4));
 const compare=(a:AnnualMeritRow,b:AnnualMeritRow)=>{const d=BigInt(b.score)*BigInt(a.max)-BigInt(a.score)*BigInt(b.max);return d>BigInt(0)?1:d<BigInt(0)?-1:a.durationMs-b.durationMs;};
 ranked.sort(compare);
 const exactTie=ranked.length>1&&compare(ranked[0],ranked[1])===0;
 const candidate=(type:string,studentId:string)=>({type,studentId,key:JSON.stringify([type,input.startYear,input.standard,studentId])});
 return {startYear:input.startYear,standard:input.standard,revision:input.revision,blockers:[...new Set(blockers)],exactTie,
 proposedChampion:blockers.length===0&&!exactTie&&ranked.length?candidate('ANNUAL_CHAMPION',ranked[0].studentId):null,
 completionCandidates:blockers.length===0?completed.map(r=>candidate('ACADEMIC_COMPLETION',r.studentId)):[],
 championPolicyStatus:'REVIEW_REQUIRED',certificateIssued:false,monetaryValuePaise:0,redeemable:false} as const;
}
