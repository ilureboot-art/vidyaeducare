import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {recognitionHistory,type RecognitionHistoryRow} from '@/lib/recognition-history-v12';
import {certificateGallery,type GalleryRecord} from '@/lib/certificate-gallery-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const {uid}=await verifyRequester(request);
 const studentId=request.nextUrl.searchParams.get('studentId')??'';
 if(request.nextUrl.searchParams.get('view')==='students'){
 const profiles=await adminDb.collection('students').where('parentId','==',uid).limit(101).get();
 if(profiles.size>100)return NextResponse.json({error:'Student list exceeds limit'},{status:409,headers});
 return NextResponse.json({students:profiles.docs.filter(d=>d.data().archived!==true).map(d=>({id:d.id,name:typeof d.data().name==='string'?d.data().name:'Student'}))},{headers});
 }
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(studentId))return NextResponse.json({error:'Student selection required'},{status:400,headers});
 const student=(await adminDb.collection('students').doc(studentId).get()).data();
 if(!student||student.parentId!==uid||student.archived===true)return NextResponse.json({error:'Student unavailable'},{status:404,headers});
 const [history,certificates]=await Promise.all([
 adminDb.collection('academicRecognitionV12').where('studentId','==',studentId).limit(5001).get(),
 adminDb.collection('academicCertificatesV12').where('studentId','==',studentId).limit(5001).get()
 ]);
 if(history.size>5000||certificates.size>5000)return NextResponse.json({error:'History exceeds summary limit'},{status:409,headers});
 return NextResponse.json({summary:recognitionHistory(studentId,history.docs.map(d=>d.data() as RecognitionHistoryRow)),certificates:certificateGallery(studentId,certificates.docs.map(d=>({...d.data(),id:d.id} as GalleryRecord)))},{headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to load achievements'},{status:e instanceof RequestAuthError?e.status:500,headers});}
}
