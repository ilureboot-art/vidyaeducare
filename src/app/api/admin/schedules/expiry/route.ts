import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {OAuth2Client} from 'google-auth-library';
import {adminDb} from '@/firebase/admin-init';
import {attempts,session,seasonalAttempts} from '@/lib/quiz-session-store';

import {mockSession} from '@/lib/mock-session-store';
import {authorizeExpiryScheduler,expiryAuthDiagnostics,SchedulerAuthError} from '@/lib/scheduler-auth-v122';
const oidcVerifier=new OAuth2Client();

export async function POST(req:NextRequest){
  try{
    const scheduler=await authorizeExpiryScheduler(req.headers,process.env.V122_SCHEDULER_EMAIL,async(token,audience)=>{
      const ticket=await oidcVerifier.verifyIdToken({idToken:token,audience});
      return ticket.getPayload();
    });
    if(!scheduler)await verifyRequester(req,true);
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
    if(e instanceof SchedulerAuthError||e instanceof RequestAuthError){
      console.warn('V122_EXPIRY_AUTH_DENIED',{...expiryAuthDiagnostics(req.headers,process.env.V122_SCHEDULER_EMAIL),
        reason:e instanceof SchedulerAuthError?e.reason:'admin_auth_denied',status:e.status});
      return NextResponse.json({error:'Expiry unavailable'},{status:e.status,headers:{'Cache-Control':'no-store'}});
    }
    return NextResponse.json({error:'Expiry unavailable'},{status:503});
  }
}
