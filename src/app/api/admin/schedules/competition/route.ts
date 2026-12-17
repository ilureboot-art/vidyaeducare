import {NextRequest,NextResponse} from 'next/server';
import {FieldValue} from 'firebase-admin/firestore';
import {z} from 'zod';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {calendar} from '@/lib/academic-v122';
import {parseIstDateTime} from '@/lib/bulk-test-schedule';

const code=z.string().regex(/^[\w-]{1,100}$/);
const text=z.string().trim().min(1).max(180);
const schema=z.object({id:code,revision:code.optional(),standard:z.string().regex(/^(?:[4-9]|10)th$/),
  year:z.number().int().min(2000).max(2099),date:text,start:text,end:text,
  subjectIds:z.array(text).min(2).max(25),exception:z.string().trim().max(300).optional(),
  allocation:z.record(z.number().int().positive().max(25)).optional(),
  chapterQuotas:z.array(z.object({subjectId:text,part:text,number:text,count:z.number().int().positive().max(25)})).optional()});
export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const input=await req.json();
    const id=code.parse(input.id);
    const ref=adminDb.collection('quizClashTournaments').doc(id);
    const audit=adminDb.collection('adminAuditLogs').doc();
    const result=await adminDb.runTransaction(async tx=>{
      const old=(await tx.get(ref)).data();
      if(old&&(!old.v122||old.revision!==input.revision||!['DRAFT','PUBLISHED'].includes(old.status)||
        old.activeAttempts||!(Date.parse(old.dateTime)>Date.now()))) throw new RequestAuthError('Review the current future revision first',409);
      const [results,attempts]=await Promise.all([
        tx.get(adminDb.collection('quizClashResults').where('tournamentId','==',id).limit(1)),
        tx.get(adminDb.collection('quizClashAttemptsV122').where('eventId','==',id).limit(1))]);
      if(!results.empty||!attempts.empty) throw new RequestAuthError('Protected participation records',409);
      const stamp={actorUid:actor.uid,entityId:id,createdAt:FieldValue.serverTimestamp()};
      if(input.action==='cancel'&&old){
        tx.update(ref,{status:'CANCELLED',cancelled:true,published:false});
        tx.create(audit,{...stamp,action:'cancel_competition',revision:old.revision});
        return {status:'CANCELLED'};
      }
      if(input.action!=='approve'||old?.published) throw new RequestAuthError('Invalid draft action',400);
      const body=schema.parse(input);
      const dateTime=parseIstDateTime(body.date,body.start),closesAt=parseIstDateTime(body.date,body.end);
      const normal=calendar(body.year).some(s=>s.kind==='quiz'&&s.start===dateTime&&s.close===closesAt);
      if(!dateTime||!closesAt||Date.parse(dateTime)<=Date.now()||Date.parse(closesAt)-Date.parse(dateTime)<1200000||
        body.date<body.year+'-06-01'||body.date>=(body.year+1)+'-04-01'||(!normal&&!body.exception)||
        new Set(body.subjectIds).size!==body.subjectIds.length)
        throw new RequestAuthError('Review academic year, future window, subjects or exception reason',400);
      const same=await tx.get(adminDb.collection('quizClashTournaments').where('standard','==',body.standard));
      if(same.docs.some(d=>d.id!==id&&!d.get('cancelled')&&Date.parse(d.get('dateTime'))<Date.parse(closesAt)&&
        Date.parse(d.get('closesAt'))>Date.parse(dateTime))) throw new RequestAuthError('Competition overlaps another window',409);
      const data={...body,dateTime,closesAt,duration:20,revision:audit.id,v122:true,status:'DRAFT',
        approval:'APPROVED',published:false,cancelled:false};
      tx.set(ref,data);
      tx.create(audit,{...stamp,action:'approve_competition_scope',before:old??null,after:data});
      return {status:'DRAFT',revision:audit.id};
    });
    return NextResponse.json(result);
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Check the competition fields'},
      {status:e instanceof RequestAuthError?e.status:e instanceof z.ZodError?400:503});
  }
}
