import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 try{
 await verifyRequester(request,true);
 const id=request.nextUrl.searchParams.get('certificateId')??'';
 if(!/^[a-f0-9]{64}$/.test(id))return NextResponse.json({error:'Invalid certificate ID'},{status:400});
 const snapshot=await adminDb.collection('adminAuditLogs').where('action','==','ACADEMIC_CERTIFICATE_REVOKED').where('certificateId','==',id).limit(51).get();
 return NextResponse.json({items:snapshot.docs.slice(0,50).map(d=>{const r=d.data();return {id:d.id,certificateId:id,actorUid:r.actorUid,reason:r.reason,createdAt:r.createdAt};}),truncated:snapshot.size>50},{headers:{'Cache-Control':'no-store'}});
 }catch(error){if(error instanceof RequestAuthError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:'Unable to retrieve audit history'},{status:500});}
}
