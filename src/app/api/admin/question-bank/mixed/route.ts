import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import {FieldValue} from 'firebase-admin/firestore';
import {adminDb} from '@/firebase/admin-init';
import {RequestAuthError,verifyRequester} from '@/lib/server-auth';
import {importPairs} from '@/lib/academic-import';
import type {Chapter} from '@/lib/academic-v122';

const value=z.string().trim().min(1).max(1200);
const body=z.object({sourceId:z.string().regex(/^[\w-]{1,128}$/),part:value,chapter:value,concept:value,
  textbook:value,columns:z.array(value).length(12),rows:z.array(z.record(value)).min(1).max(50),
  verified:z.literal(true),equivalent:z.literal(true),independent:z.literal(true)});
export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const input=body.parse(await req.json());
    const {sourceId,chapter,part,concept,textbook}=input;
    const audit=adminDb.collection('adminAuditLogs').doc();
    const count=await adminDb.runTransaction(async tx=>{
      const source=(await tx.get(adminDb.collection('scheduledTests').doc(sourceId))).data();
      const time=source?.completedAt?.toMillis?.()??source?.completedAt;
      if(!source||source.status!=='COMPLETED'||source.approval!=='APPROVED'||source.published!==true||
        source.cancelled||!Number.isFinite(time)||time>Date.now()||!source.revision||
        !source.chapters?.some((c:Chapter)=>c.number===chapter&&c.part===part&&c.concepts.includes(concept)))
        throw new RequestAuthError('Choose a verified concept from an approved completed mock.',409);
      const bank=adminDb.collection('quizClashQuestionBank');
      const [regular,mixed]=await Promise.all([tx.get(adminDb.collection('testSets')),tx.get(bank)]);
      const previous=[...regular.docs.flatMap(d=>d.get('questions')??[]),...mixed.docs.map(d=>d.data())];
      let pairs;
      try{pairs=importPairs(input.columns,input.rows,previous);}
      catch(e){throw new RequestAuthError(e instanceof Error?e.message:'Invalid bilingual CSV',400);}
      const ids=pairs.map(q=>{
        const id=createHash('sha256').update(JSON.stringify(q.text)).digest('hex');
        tx.create(bank.doc(id),{...q,id,standard:source.standard,sourceId,chapter,part,concept,textbook,
          sourceRevision:source.revision,verified:true,equivalent:true,independent:true,approvalRevision:audit.id});
        return id;
      });
      tx.create(audit,{action:'approve_independent_quiz_questions',actorUid:actor.uid,entityId:sourceId,
        ids,sourceRevision:source.revision,createdAt:FieldValue.serverTimestamp()});
      return ids.length;
    });
    return NextResponse.json({approved:count,revision:audit.id});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Review source and bilingual input'},
      {status:e instanceof RequestAuthError?e.status:e instanceof z.ZodError?400:503});
  }
}
