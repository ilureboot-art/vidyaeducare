import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {session} from '@/lib/quiz-session-store';

export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req);
    const body=await req.json();
    const data=await session(body.eventId,body.studentId,body,actor.uid,body.kind==="gk");
    return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Attempt unavailable'},
      {status:e instanceof RequestAuthError?e.status:503});
  }
}
