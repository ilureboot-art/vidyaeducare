import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {prepareQuestionReview} from '@/lib/quizclash-question-review-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const actor=await verifyRequester(request,true);
 if(!actor.permissions.includes('academic'))return NextResponse.json({error:'Academic permission required'},{status:403,headers});
 const b=await request.json();
 const draft=prepareQuestionReview(b.year,b.eventId,b.sourceRevision,b.variants);
 const result=await adminDb.runTransaction(async tx=>{
 const source=(await tx.get(adminDb.collection('quizClashSourceRegistryV12').doc(draft.sourceRevision))).data();
 if(!source||source.status!=='VERIFIED'||source.sha256!==draft.sourceRevision||!Array.isArray(source.references)||draft.variants.some(v=>v.questions.some(q=>!source.references.includes(q.sourceRef))))return null;
 const ref=adminDb.collection('quizClashQuestionApprovalsV12').doc(draft.revision);
 const prior=await tx.get(ref);
 if(prior.exists)return {revision:draft.revision,status:prior.data()?.status};
 tx.create(ref,{...draft,importedBy:actor.uid,importedAt:new Date().toISOString()});
 return {revision:draft.revision,status:'DRAFT'};
 });
 return NextResponse.json(result??{error:'Verified source required'},{status:result?200:409,headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to import question revision'},{status:e instanceof RequestAuthError?e.status:400,headers});}
}
