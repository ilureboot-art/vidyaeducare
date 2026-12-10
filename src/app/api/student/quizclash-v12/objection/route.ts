import {NextRequest,NextResponse} from 'next/server';
import {createHash} from 'node:crypto';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const {uid}=await verifyRequester(request);
 const b=await request.json();
 if(typeof b.studentId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(b.studentId)||typeof b.eventId!=='string'||!/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId)||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>2000)return NextResponse.json({error:'Invalid objection'},{status:400,headers});
 const id=createHash('sha256').update(JSON.stringify([b.eventId,b.studentId])).digest('hex');
 const result=await adminDb.runTransaction(async tx=>{
 const student=(await tx.get(adminDb.collection('students').doc(b.studentId))).data();
 const ranking=(await tx.get(adminDb.collection('quizClashRankingsV12').doc(b.eventId))).data();
 const attempt=(await tx.get(adminDb.collection('quizClashAttemptsV12').doc(id))).data();
 const ref=adminDb.collection('quizClashObjectionsV12').doc(id),prior=await tx.get(ref);
 if(!student||student.parentId!==uid||student.archived===true||!attempt||attempt.parentId!==uid||attempt.studentId!==b.studentId||attempt.eventId!==b.eventId||attempt.status!=='FINALIZED'||!ranking||ranking.status!=='PROVISIONAL'||!Number.isSafeInteger(ranking.objectionClosesAtMs)||Date.now()>=ranking.objectionClosesAtMs)return null;
 if(prior.exists)return {id,status:prior.data()?.status};
 tx.create(ref,{eventId:b.eventId,studentId:b.studentId,parentId:uid,revision:ranking.revision,reason:b.reason.trim(),status:'OPEN',createdAtMs:Date.now()});
 return {id,status:'OPEN'};
 });
 return NextResponse.json(result??{error:'Objection unavailable'},{status:result?200:409,headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to record objection'},{status:e instanceof RequestAuthError?e.status:500,headers});}
}
