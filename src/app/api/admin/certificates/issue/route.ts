import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {registerVerifiedCertificate} from '@/lib/certificate-persistence-v12';
import {issueMonthlyTopperCertificate} from '@/lib/monthly-certificate-issuance-v12';
import {issueAnnualCertificate} from '@/lib/annual-certificate-issuance-v12';
import {issueAcademicMerit,MeritEvidenceError} from '@/lib/academic-merit-issuance-v12';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 try{
 const actor=await verifyRequester(request,true);
 const raw=await request.text();
 if(Buffer.byteLength(raw)>4096)return NextResponse.json({error:'Request too large'},{status:413});
 let body;try{body=JSON.parse(raw);}catch{return NextResponse.json({error:'Invalid JSON'},{status:400});}
 if(body?.type==='ANNUAL_CHAMPION'||body?.type==='ACADEMIC_COMPLETION'){
 if(!Number.isInteger(body.startYear)||body.startYear<2000||body.startYear>2098||!Number.isInteger(body.standard)||body.standard<4||body.standard>10||(body.type==='ACADEMIC_COMPLETION'&&(typeof body.studentId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(body.studentId))))return NextResponse.json({error:'Invalid annual scope'},{status:400});
 const issued=await issueAnnualCertificate(adminDb,{startYear:body.startYear,standard:body.standard,type:body.type,studentId:body.type==='ACADEMIC_COMPLETION'?body.studentId:undefined,actorUid:actor.uid});
 return NextResponse.json(issued,{headers:{'Cache-Control':'no-store'}});
 }
 if(body?.type==='MONTHLY_TOPPER'){
 if(typeof body.month!=='string'||!/^20\d{2}-(0[1236789]|1[012])$/.test(body.month)||!Number.isInteger(body.standard)||body.standard<4||body.standard>10||typeof body.revision!=='string'||!/^[a-f0-9]{64}$/.test(body.revision))return NextResponse.json({error:'Invalid monthly scope'},{status:400});
 const issued=await issueMonthlyTopperCertificate(adminDb,body.month,body.standard,body.revision);
 return NextResponse.json({id:issued.id,status:issued.status},{headers:{'Cache-Control':'no-store'}});
 }
 if(!body||!['PERFECT_SCORE','ACADEMIC_MERIT'].includes(body.type)||typeof body.resultId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(body.resultId))return NextResponse.json({error:'Invalid issuance request'},{status:400});
 if(body.type==='ACADEMIC_MERIT'){
 const issued=await issueAcademicMerit(adminDb,body.resultId,actor.uid);
 return NextResponse.json(issued,{headers:{'Cache-Control':'no-store'}});
 }
 const result=(await adminDb.collection('academicResultsV2').doc(body.resultId).get()).data();
 if(!result||result.access!=='PAID'||result.verifiedPaid!==true||result.rankingEligible!==true||(!Number.isInteger(result.score)||result.score>25||result.score<(body.type==='PERFECT_SCORE'?25:21))||result.max!==25||!Number.isFinite(Date.parse(result.completedAt))||typeof result.studentId!=='string'||typeof result.competitionId!=='string'||!result.competitionId.trim()||!Number.isInteger(result.standard)||result.standard<4||result.standard>10)return NextResponse.json({error:'No eligible finalized result'},{status:409});
 const issued=await registerVerifiedCertificate(adminDb,{studentId:result.studentId,type:body.type==='PERFECT_SCORE'?'PERFECT_SCORE':'ACADEMIC_MERIT',standard:result.standard,scopeId:result.competitionId});
 return NextResponse.json({id:issued.id,status:issued.status},{headers:{'Cache-Control':'no-store'}});
 }catch(error){if(error instanceof MeritEvidenceError)return NextResponse.json({error:error.message},{status:409});if(error instanceof RequestAuthError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:'Unable to issue certificate'},{status:500});}
}
