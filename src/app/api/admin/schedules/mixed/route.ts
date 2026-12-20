import {regularWindow} from '@/lib/season';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { freezeMixed, type Candidate, type Source, type Scope } from '@/lib/mixed-v122';
import type { Question } from '@/lib/question-bank';
import { createHash } from 'node:crypto';

const reject=(message:string)=>new RequestAuthError(message,409);
export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const {id,confirm,action}=await req.json();
    if(typeof id!=='string'||!/^[-\w]{1,128}$/.test(id)) throw reject('Invalid competition ID');
    const event=adminDb.collection('quizClashTournaments').doc(id);
    const audit=adminDb.collection('adminAuditLogs').doc();
    const result=await adminDb.runTransaction(async tx=>{
      const draft=(await tx.get(event)).data();
      if(!draft||draft.status!=='DRAFT'||draft.published||draft.activeAttempts||draft.approval!=='APPROVED')
        throw reject('Requires an academically approved unpublished draft without attempts');
      const start=Date.parse(draft.dateTime),end=Date.parse(draft.closesAt);
      if(!regularWindow(start,end,draft.summerExceptionApproved===true))throw reject('Summer requires approval and a non-GK window');
      if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<1200000||draft.duration!==20)
        throw reject('Confirm start, closing time and 20-minute duration');
      if(!Array.isArray(draft.subjectIds)||!draft.subjectIds.every((v:unknown)=>typeof v==='string'&&v.trim())||
        !/^(4th|5th|6th|7th|8th|9th|1[012]th|[4-9]|1[012])$/.test(draft.standard)||
        !Number.isInteger(draft.year)||typeof draft.revision!=='string'||!/^[-\w]{1,100}$/.test(draft.revision))
        throw reject('Missing approved subject list, standard, starting year or revision');
      const scope:Scope={id,year:draft.year,standard:draft.standard,start,subjects:draft.subjectIds,
        revision:draft.revision,allocation:draft.allocation,chapters:draft.chapterQuotas};
      const frozen=event.collection('curriculumRevisions').doc(scope.revision);
      const previous=await tx.get(frozen);
      if(previous.exists&&action!=='publish'&&confirm!==undefined) throw reject('Revision already frozen.');
      const [mocks,sets,bank]=await Promise.all([
        tx.get(adminDb.collection('scheduledTests').where('standard','==',scope.standard)),
        tx.get(adminDb.collection('testSets')),
        tx.get(adminDb.collection('quizClashQuestionBank').where('standard','==',scope.standard))
      ]);
      const byId=new Map(sets.docs.map(d=>[d.id,d.data()] as const));
      const regular:Question[]=sets.docs.flatMap(d=>d.get('questions')??[]);
      const history:Source[]=mocks.docs.map(doc=>{
        const s=doc.data();
        const questions:Question[]=byId.get(s.testSetId)?.questions??[];
        const completedAt=s.completedAt?.toMillis?.()??(typeof s.completedAt==='number'?s.completedAt:Date.parse(s.completedAt));
        const originalDate=s.originalDate??s.dateTime;
        if(s.status==='COMPLETED'&&s.published===true&&(!Number.isFinite(completedAt)||!Number.isFinite(Date.parse(originalDate))))
          throw reject('Unverified completion date for '+doc.id);
        return {id:doc.id,testSetId:s.testSetId,standard:s.standard,subjectId:s.subjectId,subject:s.subject,
          originalDate,completedAt,status:s.status,published:s.published===true,approval:questions.length===25?s.approval:'UNKNOWN',
          chapters:s.chapters??[],revision:s.revision,questionIds:questions.map(q=>q.id)};
      });
      const candidates=bank.docs.map(doc=>({...doc.data(),id:doc.id} as Candidate));
      let snapshot;
      try{snapshot=JSON.parse(freezeMixed(scope,history,candidates,Date.now(),regular));}
      catch(e){throw reject(e instanceof Error?e.message:'Invalid curriculum');}
      const {frozenAt,...review}=snapshot;
      const selected=candidates.filter(q=>snapshot.questionIds.includes(q.id));
      const digest=createHash('sha256').update(JSON.stringify({review,selected,end})).digest('hex');
      if(action==='publish'){
        if(process.env.ENABLE_V122_QUIZ_ADMISSION!=='1') throw reject('Competition admission is on hold.');
        if(!previous.exists||previous.get('digest')!==digest||draft.curriculumDigest!==digest||
          draft.frozenRevision!==draft.revision||confirm!==digest) throw reject('A matching frozen revision is required.');
        if(Date.now()>=start) throw reject('This competition has started.');
        tx.update(event,{status:'PUBLISHED',published:true,publishedAt:FieldValue.serverTimestamp()});
        tx.create(audit,{actorUid:actor.uid,action:'publish_mixed_curriculum',entityId:id,
          revision:scope.revision,digest,createdAt:FieldValue.serverTimestamp()});
        return {digest,review,frozen:true,published:true};
      }
      if(confirm!==undefined){
        if(confirm!==digest) throw reject('Draft or source content changed. Preview again.');
        tx.create(frozen,{...snapshot,questions:selected,digest,endsAt:end,actorUid:actor.uid});
        tx.update(event,{frozenRevision:scope.revision,curriculumDigest:digest});
        tx.create(audit,{actorUid:actor.uid,action:'freeze_mixed_curriculum',entityId:id,revision:scope.revision,
          digest,createdAt:FieldValue.serverTimestamp()});
      }
      if(previous.exists&&previous.get('digest')!==digest) throw reject('Sources changed. Review a new revision.');
      return {digest,review,frozen:previous.exists||confirm!==undefined,published:false};
    });
    return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to verify mixed curriculum'},
      {status:e instanceof RequestAuthError?e.status:500});
  }
}
