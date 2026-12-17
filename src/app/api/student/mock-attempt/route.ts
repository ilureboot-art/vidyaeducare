import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {mockSession} from '@/lib/mock-session-store';
export async function POST(req:NextRequest){
 try{
  const actor=await verifyRequester(req);
  const body=await req.json();
  if(!body||typeof body!=='object'||Array.isArray(body))throw new RequestAuthError('Invalid request',400);
  return NextResponse.json(await mockSession(actor.uid,body),{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){
  return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Mock attempt unavailable'},{status:e instanceof RequestAuthError?e.status:503,headers:{'Cache-Control':'private, no-store'}});
 }
}
