import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {OAuth2Client} from 'google-auth-library';
import {adminDb} from '@/firebase/admin-init';
import {attempts,session,seasonalAttempts} from '@/lib/quiz-session-store';

import {mockSession} from '@/lib/mock-session-store';

export async function POST(req:NextRequest){
  try{
    const service=process.env.V122_SCHEDULER_EMAIL;
    if(service&&req.headers.get('x-cloudscheduler')==='true'){
      const url='https://studio--vidyaeducare.us-central1.hosted.app/api/admin/schedules/expiry';
      const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
      if(!token) throw new RequestAuthError('Unauthorized',401);
      const ticket=await new OAuth2Client().verifyIdToken({idToken:token,audience:url}).catch(()=>null);
      const payload=ticket?.getPayload();
      if(!payload?.email_verified||payload.email!==service||!service.endsWith('@vidyaeducare.iam.gserviceaccount.com'))
        throw new RequestAuthError('Unauthorized',403);
    }else await verifyRequester(req,true);
    const due=await attempts.where('expiresAt','>',0).where('expiresAt','<=',Date.now()).limit(200).get();
    const failed:string[]=[];
    for(let i=0;i<due.size;i+=10){
      await Promise.all(due.docs.slice(i,i+10).map(async row=>{
        try{await session(row.get('eventId'),row.get('studentId'),{action:'status'},null);}
        catch{failed.push(row.id);}
      }));
    }
    const seasonal=await seasonalAttempts.where('expiresAt','>',0).where('expiresAt','<=',Date.now()).limit(200).get();
    for(const row of seasonal.docs){
      try{await session(row.get('eventId'),row.get('studentId'),{action:'status'},null,true);}
      catch{failed.push(row.id);}
    }
    const mockDue=await adminDb.collection('mockAttemptsV122').where('expiresAt','>',0).where('expiresAt','<=',Date.now()).limit(200).get();
    for(let i=0;i<mockDue.size;i+=10){
      await Promise.all(mockDue.docs.slice(i,i+10).map(async row=>{
        try{await mockSession(null,{studentId:row.get('studentId'),testId:row.get('testId'),action:'status'});}
        catch{failed.push(row.id);}
      }));
    }
    const ended=await adminDb.collection('scheduledTests').where('availabilityEndsAt','<=',new Date()).get();
    let completed=0;
    for(const doc of ended.docs){
      if(!doc.get('v122')||doc.get('status')!=='PUBLISHED') continue;
      const changed=await adminDb.runTransaction(async tx=>{
        const row=(await tx.get(doc.ref)).data();
        if(!row?.v122||row.status!=='PUBLISHED'||row.published!==true||row.cancelled||row.activeAttempts||
          !(Date.parse(row.closesAt)<=Date.now())||row.approval!=='APPROVED') return false;
        tx.update(doc.ref,{status:'COMPLETED',completedAt:Date.parse(row.closesAt)});
        return true;
      });
      if(changed) completed++;
    }
    return NextResponse.json({seasonalExamined:seasonal.size,examined:due.size,mockExamined:mockDue.size,failed,completed},{status:failed.length?503:200,headers:{'Cache-Control':'no-store'}});
  }catch(e){
    return NextResponse.json({error:'Expiry unavailable'},{status:e instanceof RequestAuthError?e.status:503});
  }
}
