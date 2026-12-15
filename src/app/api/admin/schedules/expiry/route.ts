import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {attempts,session} from '@/lib/quiz-session-store';

export async function POST(req:NextRequest){
  try{
    await verifyRequester(req,true);
    const due=await attempts.where('expiresAt','>',0).where('expiresAt','<=',Date.now()).limit(50).get();
    const failed:string[]=[];
    for(const row of due.docs){
      try{await session(row.get('eventId'),row.get('studentId'),{action:'status'},null);}
      catch{failed.push(row.id);}
    }
    return NextResponse.json({examined:due.size,failed},{headers:{'Cache-Control':'no-store'}});
  }catch(e){
    return NextResponse.json({error:'Expiry unavailable'},{status:e instanceof RequestAuthError?e.status:503});
  }
}
