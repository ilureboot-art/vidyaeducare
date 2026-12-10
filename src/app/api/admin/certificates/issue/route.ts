import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {registerVerifiedCertificate} from '@/lib/certificate-persistence-v12';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 try{
 await verifyRequester(request,true);
 const raw=await request.text();
 if(Buffer.byteLength(raw)>4096)return NextResponse.json({error:'Request too large'},{status:413});
 let body;try{body=JSON.parse(raw);}catch{return NextResponse.json({error:'Invalid JSON'},{status:400});}
 if(!body||body.type!=='PERFECT_SCORE'||typeof body.resultId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(body.resultId))return NextResponse.json({error:'Invalid issuance request'},{status:400});
 const result=(await adminDb.collection('academicResultsV2').doc(body.resultId).get()).data();
 if(!result||result.access!=='PAID'||result.verifiedPaid!==true||result.rankingEligible!==true||result.score!==25||result.max!==25||!Number.isFinite(Date.parse(result.completedAt))||typeof result.studentId!=='string'||typeof result.competitionId!=='string'||!result.competitionId.trim()||!Number.isInteger(result.standard)||result.standard<4||result.standard>10)return NextResponse.json({error:'No eligible finalized result'},{status:409});
 const issued=await registerVerifiedCertificate(adminDb,{studentId:result.studentId,type:'PERFECT_SCORE',standard:result.standard,scopeId:result.competitionId});
 return NextResponse.json({id:issued.id,status:issued.status},{headers:{'Cache-Control':'no-store'}});
 }catch(error){if(error instanceof RequestAuthError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:'Unable to issue certificate'},{status:500});}
}
