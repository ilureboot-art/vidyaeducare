import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
export async function GET(req:NextRequest){
 try{
  await verifyRequester(req);
  const rows=await adminDb.collection('testSets').select('standard','subject').get();
  const metadata=rows.docs.flatMap(d=>{
   const {standard,subject}=d.data();
   return typeof standard==='string'&&typeof subject==='string'?[{standard,subject}]:[];
  });
  return NextResponse.json({metadata},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return NextResponse.json({error:'Metadata unavailable'},{status:e instanceof RequestAuthError?e.status:503});}
}
