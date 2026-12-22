import {NextRequest,NextResponse} from 'next/server';
import {Timestamp,FieldValue} from 'firebase-admin/firestore';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
import {mockOverride} from '@/lib/mock-window';

export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const body=await req.json();
    if(typeof body.id!=='string'||!/^[-\w]{1,150}$/.test(body.id)) throw new RequestAuthError('Invalid schedule',400);
    const ref=adminDb.collection('scheduledTests').doc(body.id);
    const audit=adminDb.collection('adminAuditLogs').doc();
    await adminDb.runTransaction(async tx=>{
      const current=(await tx.get(ref)).data();
      if(!current||current.dateTime!==body.previous||current.duration!==body.previousDuration||
         (current.closesAt??null)!==body.previousClose||current.activeAttempts||
         ['ACTIVE','IN_PROGRESS','CANCELLED','COMPLETED','FINALIZED'].includes(String(current.status).toUpperCase()))
        throw new RequestAuthError('Session changed or protected. Refresh first.',409);
      const [results,ranks,same]=await Promise.all([
        tx.get(adminDb.collection('testResults').where('testId','==',ref.id).limit(1)),
        tx.get(adminDb.collection('leaderboard').where('testId','==',ref.id).limit(1)),
        tx.get(adminDb.collection('scheduledTests').where('standard','==',current.standard))
      ]);
      const now=Date.now();
      if(!results.empty||!ranks.empty||!(Date.parse(current.dateTime)>now)||
        (current.startsAt&&!(current.startsAt.toMillis()>now))) throw new RequestAuthError('Session started or has results.',409);
      let changes;
      try{changes=mockOverride(body.dateTime,body.closesAt,body.duration,now);}
      catch{throw new RequestAuthError('Invalid future availability window',400);}
      if(same.docs.some(d=>d.id!==ref.id&&d.get('subject')===current.subject&&d.get('board')===current.board&&
        Date.parse(d.get('dateTime'))===Date.parse(changes.dateTime)&&d.get('status')!=='CANCELLED'))
        throw new RequestAuthError('Subject already scheduled at this time.',409);
      const before={dateTime:current.dateTime,closesAt:current.closesAt??null,duration:current.duration};
      tx.update(ref,{...changes,availabilityEndsAt:body.legacyWindow===true?FieldValue.delete():Timestamp.fromDate(new Date(changes.closesAt)),closesAt:body.legacyWindow===true?FieldValue.delete():changes.closesAt,startsAt:Timestamp.fromDate(new Date(changes.dateTime)),updatedAt:FieldValue.serverTimestamp(),lastModifiedBy:actor.uid});
      tx.create(audit,{actorUid:actor.uid,entityId:ref.id,action:'mock_window',before,after:{...changes,closesAt:body.legacyWindow===true?null:changes.closesAt},createdAt:FieldValue.serverTimestamp()});
    });
    return NextResponse.json({updated:true});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Schedule update failed'},
      {status:e instanceof RequestAuthError?e.status:500});
  }
}
