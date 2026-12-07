export const POLICY = { tests:20, questions:25, minutes:15, monthlyRewardPaise:200000, prizesPaise:[25000,20000,15000,10000,5000] } as const;
export type Access = 'FREE'|'PAID';
export function allocate(ids: readonly string[]): string[][] {
 const n=ids.length;
 if(new Set(ids).size!==n || ids.some(x=>!x.trim())) throw Error('Invalid chapter IDs');
 if(n===10) return ids.flatMap(x=>[[x],[x]]);
 if(n<20||n>40) throw Error('Approved allocation required');
 const singles=40-n;
 const groups=ids.slice(0,singles).map(x=>[x]);
 for(let i=singles;i<n;i+=2) groups.push(ids.slice(i,i+2));
 return groups;
}
export function scheduleSlots(startYear:number) {
 if(!Number.isInteger(startYear)||startYear<2000||startYear>9998) throw Error('Invalid academic year');
 return Array.from({length:20},(_,i)=>{const m=5+Math.floor(i/2);return {sequence:i+1,year:startYear+Math.floor(m/12),month:m%12+1,monthlyTestNumber:i%2+1};});
}
export function accessMode(languageCode:string|null, override?:Access):Access {
 return override ?? (['mr','en','hi'].includes(languageCode??'')?'FREE':'PAID');
}
export function above80(score:number,max:number):boolean {
 return Number.isFinite(score)&&Number.isFinite(max)&&max>0&&score>=0&&score<=max&&score*5>max*4;
}
export type Attempt={studentId:string;standard:number;testId:string;access:Access;verifiedPaid:boolean;live:boolean;valid:boolean;score:number;max:number};
export function competitive(a:Attempt):boolean {return a.access==='PAID'&&a.verifiedPaid&&a.live&&a.valid&&Number.isFinite(a.score)&&Number.isFinite(a.max)&&a.max>0&&a.score>=0&&a.score<=a.max;}
export function perTestCash(a:Attempt):boolean {return competitive(a)&&above80(a.score,a.max);}
// Input must be server-filtered to one academic month and one student/standard.
export function monthlyCandidate(attempts:readonly Attempt[]) {
 const paid=attempts.filter(competitive);
 if(new Set(paid.map(a=>a.testId)).size!==paid.length||new Set(paid.map(a=>a.studentId+':'+a.standard)).size>1) throw Error('Invalid monthly aggregation scope');
 const score=paid.reduce((s,a)=>s+a.score,0),max=paid.reduce((s,a)=>s+a.max,0);
 return {score,max,eligible:above80(score,max),count:paid.length};
}
