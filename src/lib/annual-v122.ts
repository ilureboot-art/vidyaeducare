import {academicOnly} from './season';
export type Result={year:number;standard:number;studentId:string;eventId:string;kind:'mock'|'quiz'|'gk';
  subject:string;score:number;finalized:boolean;eligible:boolean};
export type Rules={method?:'weighted_mean'|'equal_subject_mean';year:number;standard:number;revision:string;approved:boolean;minParticipation:number;
  qualifyingPercent:number;mockWeight:number;quizWeight:number;top:number;champion?:'all_first'|'single_first';tie:'shared'|'participation'};

// Calculation only. No publication or financial effects.
export function annualPreview(r:Rules,results:Result[]){
  if(r.approved!==true||!r.revision||![r.standard,r.top,r.minParticipation,r.year].every(Number.isInteger)||
    r.standard<4||r.standard>12||r.top<1||r.minParticipation<1||
    ![r.mockWeight,r.quizWeight,r.qualifyingPercent].every(n=>Number.isFinite(n)&&n>=0&&n<=100)||
    r.mockWeight+r.quizWeight!==100||!['shared','participation'].includes(r.tie)) throw Error('Approved annual rules required');
  const groups=new Map<string,Result[]>();
  for(const result of results){
    if(!academicOnly(result)||result.year!==r.year||result.standard!==r.standard||result.finalized!==true||result.eligible!==true) continue;
    const rows=groups.get(result.studentId)??[];
    if(!['mock','quiz'].includes(result.kind)||!result.studentId||!result.eventId||!Number.isInteger(result.score)||result.score<0||result.score>25||
      rows.some(x=>x.eventId===result.eventId&&x.kind===result.kind)) throw Error('Invalid or duplicate annual result');
    groups.set(result.studentId,[...rows,result]);
  }
  const mean=(rows:Result[])=>rows.reduce((a,b)=>a+b.score,0)*4/(rows.length||1);
  const standings=Array.from(groups,([studentId,rows])=>{
    const mocks=rows.filter(x=>x.kind==='mock');
    const subjects=Object.fromEntries([...new Set(mocks.map(x=>x.subject))].map(s=>[s,mean(mocks.filter(x=>x.subject===s))]));
    const values=Object.values(subjects);
    const mock=r.method==='equal_subject_mean'&&values.length?values.reduce((a,b)=>a+b,0)/values.length:mean(mocks);
    const quiz=mean(rows.filter(x=>x.kind==='quiz'));
    const percent=(mock*r.mockWeight+quiz*r.quizWeight)/100;
    return {studentId,percent,mock,quiz,subjects,participation:rows.length,qualified:rows.length>=r.minParticipation&&percent>=r.qualifyingPercent};
  });
  const order=(a:typeof standings[number],b:typeof standings[number])=>b.percent-a.percent||
    (r.tie==='participation'?b.participation-a.participation:0);
  const ranked=standings.filter(x=>x.qualified).sort(order);
  let rank=0;
  const toppers=ranked.map((row,i)=>{
    if(!i||order(ranked[i-1],row)) rank=i+1;
    return {...row,rank};
  }).filter(x=>x.rank<=r.top);
  const leaders=toppers.filter(x=>x.rank===1);
  const requiresDecision=r.champion==='single_first'&&leaders.length>1;
  return {revision:r.revision,standings,toppers,requiresDecision,champions:requiresDecision?[]:leaders,published:false,rewardsEnabled:false};
}

export function annualCredit(before:number,amountPaise:number){
  const cents=Math.round(before*100);
  if(!Number.isFinite(before)||before<0||Math.abs(before*100-cents)>0.00001||
    !Number.isSafeInteger(amountPaise)||amountPaise<=0||!Number.isSafeInteger(cents+amountPaise))
    throw Error('Invalid wallet balance or reward amount');
  return (cents+amountPaise)/100;
}
