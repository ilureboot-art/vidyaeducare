import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {revokeCertificate} from '@/lib/certificate-revocation-v12';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 try{
 const admin=await verifyRequester(request,true);
 const raw=await request.text();
 if(Buffer.byteLength(raw)>8192)return NextResponse.json({error:'Request too large'},{status:413});
 let body;
 try{body=JSON.parse(raw);}catch{return NextResponse.json({error:'Invalid JSON'},{status:400});}
 if(!body||typeof body.id!=='string'||!/^[a-f0-9]{64}$/.test(body.id)||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>1000)return NextResponse.json({error:'Invalid revocation request'},{status:400});
 return NextResponse.json(await revokeCertificate(adminDb,body.id,admin.uid,body.reason),{headers:{'Cache-Control':'no-store'}});
 }catch(error){
 if(error instanceof RequestAuthError)return NextResponse.json({error:error.message},{status:error.status});
 return NextResponse.json({error:'Unable to revoke certificate'},{status:500});
 }
}
