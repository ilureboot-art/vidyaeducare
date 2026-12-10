import {NextRequest,NextResponse} from 'next/server';
import {createHash} from 'node:crypto';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {validatePublication,type PrivateQuestion} from '@/lib/quizclash-publication-validation-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
class Conflict extends Error {}
export async function POST(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const actor=await verifyRequester(request,true);
 if(!actor.permissions.includes('academic'))return NextResponse.json({error:'Academic permission required'},{status:403,headers});
 const b=await request.json();
 if(!Number.isInteger(b.year)||b.year<2000||b.year>2098||typeof b.eventId!=='string'||!/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId)||typeof b.approvalId!=='string'||!/^[a-f0-9]{64}$/.test(b.approvalId))return NextResponse.json({error:'Invalid publication scope'},{status:400,headers});
 const result=await adminDb.runTransaction(async tx=>{
 const approval=(await tx.get(adminDb.collection('quizClashQuestionApprovalsV12').doc(b.approvalId))).data();
 if(!approval||approval.status!=='APPROVED'||approval.eventId!==b.eventId||approval.year!==b.year||approval.reviewed!==true||approval.equivalenceApproved!==true||typeof approval.reviewedBy!=='string'||!approval.reviewedBy||typeof approval.sourceRevision!=='string'||!Array.isArray(approval.questions))throw new Conflict('Approved question evidence unavailable');
 const questions:PrivateQuestion[]=approval.questions.map((q:PrivateQuestion)=>({id:q.id,prompt:q.prompt,options:q.options,correctIndex:q.correctIndex}));
 const revision=createHash('sha256').update(JSON.stringify([b.eventId,approval.sourceRevision,questions])).digest('hex');
 if(revision!==approval.questionRevision)throw new Conflict('Question revision mismatch');
 const {event}=validatePublication(b.year,b.eventId,questions,approval as {sourceRevision:string;reviewed:boolean;equivalenceApproved:boolean});
 const eventRef=adminDb.collection('quizClashEventsV12').doc(event.id),bankRef=adminDb.collection('quizClashPrivateQuestionsV12').doc(event.id);
 const existing=await tx.get(eventRef),bank=await tx.get(bankRef);
 if(existing.exists||bank.exists){
 if(existing.data()?.status==='PUBLISHED'&&existing.data()?.questionRevision===revision&&existing.data()?.approvalId===b.approvalId&&bank.data()?.revision===revision)return {eventId:event.id,status:'ALREADY_PUBLISHED'};
 throw new Conflict('Existing event or bank conflict');
 }
 if(Date.now()>=Date.parse(event.startsAt))throw new Conflict('Publication window closed');
 tx.create(bankRef,{revision,questions,sourceRevision:approval.sourceRevision,approvalId:b.approvalId});
 tx.create(eventRef,{...event,status:'PUBLISHED',questionRevision:revision,approvalId:b.approvalId,publishedBy:actor.uid,publishedAt:new Date().toISOString()});
 return {eventId:event.id,status:'PUBLISHED'};
 });
 return NextResponse.json(result,{headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError||e instanceof Conflict?e.message:'Unable to publish verified event'},{status:e instanceof RequestAuthError?e.status:e instanceof Conflict?409:500,headers});}
}
