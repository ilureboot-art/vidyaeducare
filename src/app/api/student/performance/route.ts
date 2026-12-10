import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {academicPerformanceReport} from '@/lib/academic-performance-report-v12';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const headers={'Cache-Control':'private, no-store'};
 try{
 const {uid}=await verifyRequester(request);
 const id=request.nextUrl.searchParams.get('studentId')??'',year=request.nextUrl.searchParams.get('year')??'';
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>9998)return NextResponse.json({error:'Invalid report scope'},{status:400,headers});
 const student=(await adminDb.collection('students').doc(id).get()).data();
 if(!student||student.parentId!==uid||student.archived===true)return NextResponse.json({error:'Student unavailable'},{status:404,headers});
 const results=await adminDb.collection('academicResultsV2').where('studentId','==',id).limit(5001).get();
 if(results.size>5000)return NextResponse.json({error:'Report exceeds current processing limit'},{status:409,headers});
 return NextResponse.json(academicPerformanceReport(results.docs.map(d=>d.data() as Parameters<typeof academicPerformanceReport>[0][number]),id,uid,Number(year)),{headers});
 }catch(e){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to load performance report'},{status:e instanceof RequestAuthError?e.status:500,headers});}
}
