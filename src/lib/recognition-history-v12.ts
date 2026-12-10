export type RecognitionHistoryRow={studentId:string;eventId:string;standard:number;score:number;xp:number;badge:string;createdAt:string};
export function recognitionHistory(studentId:string,rows:readonly RecognitionHistoryRow[]){
 if(!studentId.trim())throw Error('Invalid student');
 const seen=new Set<string>();
 const badges:Record<string,number>={BRONZE:0,SILVER:0,GOLD:0,PLATINUM:0};
 let totalXp=0;
 for(const r of rows){
 const expectedBadge=['BRONZE','BRONZE','SILVER','GOLD','PLATINUM'][r.score-21];
 if(r.studentId!==studentId||!r.eventId.trim()||seen.has(r.eventId)||!Number.isInteger(r.standard)||r.standard<4||r.standard>10||!Number.isInteger(r.score)||r.score<21||r.score>25||r.xp!==(r.score-20)*10||r.badge!==expectedBadge||!Number.isFinite(Date.parse(r.createdAt)))throw Error('Invalid recognition history');
 seen.add(r.eventId);totalXp+=r.xp;badges[r.badge]++;
 }
 return {totalXp,badges,achievementCount:rows.length,history:[...rows].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.eventId.localeCompare(b.eventId)).map(({eventId,standard,score,xp,badge,createdAt})=>({eventId,standard,score,xp,badge,createdAt})),redeemable:false as const};
}
