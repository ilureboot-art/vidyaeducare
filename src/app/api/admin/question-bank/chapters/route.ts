import { NextRequest,NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester,RequestAuthError } from '@/lib/server-auth';
import { reviewChapters } from '@/lib/chapter-review';
import type { TestSet } from '@/lib/question-bank';
import { isDeepStrictEqual } from 'node:util';

export async function POST(request:NextRequest){
  try{
    const actor=await verifyRequester(request,true);
    const body=await request.json();
    const original=body?.original;
    if(typeof original?.id!=='string'||!/^[-\w]{1,150}$/.test(original.id)||!['English','Marathi','Semi-English'].includes(body.medium)||body.confirmed!==true||!['FREE','PAID'].includes(body.category))
      throw new RequestAuthError('Confirm the reviewed set.',400);
    const ref=adminDb.collection('testSets').doc(original.id);
    const audit=adminDb.collection('adminAuditLogs').doc();
    await adminDb.runTransaction(async tx=>{
      const snapshot=await tx.get(ref);
      if(!snapshot.exists) throw new RequestAuthError('Set no longer exists.',404);
      const set={...snapshot.data(),id:ref.id} as TestSet;
      for(const key of ['board','standard','subject','name','questions','chapters','setNumber','approval','accessCategory','medium','academicRevision'] as const)
        if(!isDeepStrictEqual(set[key],original[key])) throw new RequestAuthError('Set changed. Refresh before reviewing.',409);
      let reviewed;
      try {reviewed=reviewChapters(set,body.setNumber,body.chapters);}
      catch(error){throw new RequestAuthError(error instanceof Error?error.message:'Invalid metadata',400);}
      tx.update(ref,{...reviewed,medium:body.medium,accessCategory:body.category,approval:'APPROVED',academicRevision:audit.id});
      tx.create(audit,{action:'academic_set_approval',entityId:ref.id,actorUid:actor.uid,
        createdAt:FieldValue.serverTimestamp(),before:{accessCategory:set.accessCategory??null,chapters:set.chapters??[],setNumber:set.setNumber??null,
          approval:set.approval??null},after:{...reviewed,medium:body.medium,accessCategory:body.category},questionIds:set.questions.map(q=>q.id)});
    });
    return NextResponse.json({revision:audit.id});
  }catch(error){
    return NextResponse.json({error:error instanceof RequestAuthError?error.message:'Review failed'},
      {status:error instanceof RequestAuthError?error.status:500});
  }
}
