import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {certificateKey,publicCertificateView,type CertificateScope,type CertificateRecord} from '@/lib/recognition-certificate-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const {uid}=await verifyRequester(request);
 const id=request.nextUrl.searchParams.get('id')??'';
 if(!/^[a-f0-9]{64}$/.test(id))return NextResponse.json({error:'Invalid certificate ID'},{status:400,headers});
 const record=await adminDb.runTransaction(async tx=>{
 const r=(await tx.get(adminDb.collection('academicCertificatesV12').doc(id))).data();
 if(!r||r.studentId!==uid||r.status!=='ACTIVE'||certificateKey(r as CertificateScope)!==id||!publicCertificateView(r.verificationCode,r as CertificateRecord).verified)return null;
 const lookup=(await tx.get(adminDb.collection('academicCertificateVerificationV12').doc(r.verificationCode))).data();
 if(lookup?.certificateId!==id)return null;
 return {id,type:r.type,standard:r.standard,issuedAt:r.issuedAt,status:r.status,verificationCode:r.verificationCode};
 },{readOnly:true});
 if(!record)return NextResponse.json({error:'Certificate unavailable'},{status:404,headers});
 return NextResponse.json(record,{headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to retrieve certificate'},{status:e instanceof RequestAuthError?e.status:500,headers});}
}
