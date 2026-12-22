import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';

export async function GET(req:NextRequest){
 try{
  const actor=await verifyRequester(req);
  const enabled=process.env.ENABLE_V122_AI_UNPAID_TRIAL==='1';
  if(!enabled)return NextResponse.json({enabled:false,doubtRemaining:0,notesRemaining:0},{headers:{'Cache-Control':'private, no-store'}});
  const snap=await adminDb.collection('aiTrialsV122').doc(actor.uid).get();
  const used=snap.data()??{};
  const remaining=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0?Math.max(0,5-Number(v)):v===undefined?5:0;
  return NextResponse.json({enabled:true,doubtRemaining:remaining(used.doubtUses),notesRemaining:remaining(used.notesUses)},
   {headers:{'Cache-Control':'private, no-store'}});
 }catch(error){
  return NextResponse.json({error:'AI trial status unavailable'},{status:error instanceof RequestAuthError?error.status:503,headers:{'Cache-Control':'private, no-store'}});
 }
}
