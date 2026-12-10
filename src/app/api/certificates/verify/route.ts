import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRegisteredCertificate} from '@/lib/certificate-persistence-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
 const code=request.nextUrl.searchParams.get('code')??'';
 if(!/^[a-f0-9]{48}$/.test(code))return NextResponse.json({verified:false},{status:400,headers});
 try{
 const result=await verifyRegisteredCertificate(adminDb,code);
 return NextResponse.json(result,{headers});
 }catch{
 return NextResponse.json({error:'Verification temporarily unavailable'},{status:503,headers});
 }
}
