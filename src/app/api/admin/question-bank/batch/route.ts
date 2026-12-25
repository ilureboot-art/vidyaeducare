import {NextRequest,NextResponse} from 'next/server';
import {FieldValue} from 'firebase-admin/firestore';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {buildAcademicBatch,sha,type ExistingBank} from '@/lib/academic-batch-import';

export async function POST(req:NextRequest){
 try{
  const actor=await verifyRequester(req,true);
  const body=await req.json();
  if(!body||!Array.isArray(body.banks)||body.banks.length<1||body.banks.length>40||
    (body.confirm!==undefined&&(typeof body.confirm!=='string'||! /^[a-f0-9]{64}$/.test(body.confirm)||body.reviewed!==true)))
    throw new RequestAuthError('Invalid batch or explicit question-level review missing.',400);
  const result=await adminDb.runTransaction(async tx=>{
    // All current banks are consulted, not only the candidate grade. No existing question is overwritten.
    const collection=adminDb.collection('testSets');
    const current=await tx.get(collection);
    const existing=current.docs.map(s=>({...s.data(),id:s.id} as ExistingBank));
    let plan;
    try{plan=buildAcademicBatch(body.banks,existing)}catch(e){throw new RequestAuthError(e instanceof Error?e.message:'Invalid reviewed manifest',400)}
    const rows=plan.map(({id,status,sourceDigest,collisions,bank})=>({id,status,sourceDigest,collisions,name:bank.name}));
    const digest=sha([rows,current.docs.map(d=>[d.id,d.updateTime.toMillis()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
    if(body.confirm!==undefined){
      if(body.confirm!==digest)throw new RequestAuthError('Inventory or manifest changed; run a fresh preview.',409);
      for(const item of plan){
        if(item.status!=='CREATE')continue;
        const audit=adminDb.collection('adminAuditLogs').doc();
        // Per-set academic revision and audit use the same verification routine as the single-set review.
        tx.create(collection.doc(item.id),{...item.bank,approval:'APPROVED',academicRevision:audit.id});
        tx.create(audit,{action:'academic_set_approval',entityId:item.id,actorUid:actor.uid,createdAt:FieldValue.serverTimestamp(),
          after:{setNumber:item.bank.setNumber,chapters:item.bank.chapters,medium:item.bank.medium,accessCategory:item.bank.accessCategory},
          sourceCommit:item.bank.sourceCommit,reviewRef:item.bank.reviewRef,sourceDigest:item.sourceDigest,questionIds:item.bank.questions.map(q=>q.id)});
      }
    }
    return {rows,digest,dryRun:body.confirm===undefined,created:body.confirm===undefined?0:rows.filter(r=>r.status==='CREATE').length};
  });
  return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Batch rejected; no changes committed'},{status:e instanceof RequestAuthError?e.status:503});}
}
