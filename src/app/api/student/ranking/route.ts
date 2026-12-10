import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {academicMonth,approvedMonthlyRanking} from '@/lib/monthly-participation-v2';
import {annualCertificateEvidence} from '@/lib/annual-certificate-evidence-v12';
import {rewardDigest} from '@/lib/assessment-competition-v2';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const {uid}=await verifyRequester(request);
 const id=request.nextUrl.searchParams.get('studentId')??'',standard=Number(request.nextUrl.searchParams.get('standard')),year=Number(request.nextUrl.searchParams.get('year')),month=request.nextUrl.searchParams.get('month');
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||!Number.isInteger(standard)||standard<4||standard>10||!Number.isInteger(year)||year<2000||year>2098)return NextResponse.json({error:'Invalid ranking scope'},{status:400,headers});
 const student=(await adminDb.collection('students').doc(id).get()).data();
 if(!student||student.parentId!==uid||student.archived===true)return NextResponse.json({error:'Student unavailable'},{status:404,headers});
 if(month){
 if(!/^20\d{2}-(0[1236789]|1[012])$/.test(month)||academicMonth(month).academicYear!==year)return NextResponse.json({error:'Invalid month'},{status:400,headers});
 const ranking=await adminDb.runTransaction(tx=>approvedMonthlyRanking(adminDb,tx,month,undefined,standard),{readOnly:true});
 const group=ranking.standards.find(g=>g.standard===standard);
 const row=group?.participants.find(p=>p.studentId===id);
 const index=group?.rankings.findIndex(p=>p.studentId===id)??-1;
 const closed=Date.now()>=Date.parse(academicMonth(month).end)+900000;
 const ready=closed&&!!group&&!group.blockers.length;
 const rank=index<0||!ready?null:1+group!.rankings.filter(p=>p.score*group!.rankings[index].max>group!.rankings[index].score*p.max||(p.score*group!.rankings[index].max===group!.rankings[index].score*p.max&&p.durationMs<group!.rankings[index].durationMs)).length;
 return NextResponse.json({kind:'monthly',ready,rank,eligible:row?.eligible??false,score:row?.score??0,max:row?.max??0,required:row?.requiredCount??0,completed:row?.completedCount??0,blockers:group?.blockers??[],closed},{headers});
 }
 if(Date.now()<Date.parse(String(year+1)+'-04-01T00:15:00+05:30'))return NextResponse.json({kind:'annual',ready:false,closed:false,championCandidate:false},{headers});
 const evidence=await adminDb.runTransaction(async tx=>{
 const months=[];
 for(let i=0;i<10;i++){const m=String(year+Math.floor((i+5)/12))+'-'+String((i+5)%12+1).padStart(2,'0');const r=await approvedMonthlyRanking(adminDb,tx,m,undefined,standard);const g=r.standards.find(x=>x.standard===standard);if(!g)throw Error('Missing evidence');months.push({month:m,revision:r.revision,blockers:g.blockers,participants:g.participants});}
 return annualCertificateEvidence(year,standard,months,rewardDigest(months.map(m=>[m.month,m.revision])));
 },{readOnly:true});
 return NextResponse.json({kind:'annual',closed:true,ready:!evidence.blockers.length,championCandidate:evidence.proposedChampion?.studentId===id,completionCandidate:evidence.completionCandidates.some(p=>p.studentId===id),blockers:evidence.blockers},{headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to load ranking'},{status:e instanceof RequestAuthError?e.status:500,headers});}
}
