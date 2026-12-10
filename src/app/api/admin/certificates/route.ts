import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {FieldPath,type Query} from 'firebase-admin/firestore';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 try{
 await verifyRequester(request,true);
 const p=request.nextUrl.searchParams;
 const student=p.get('studentId'),standard=p.get('standard'),status=p.get('status'),cursor=p.get('cursor');
 if((student!==null&&!/^[A-Za-z0-9_-]{1,150}$/.test(student))||(standard!==null&&!/^[4-9]$|^10$/.test(standard))||(status!==null&&!['ACTIVE','REVOKED'].includes(status))||(cursor!==null&&!/^[a-f0-9]{64}$/.test(cursor)))return NextResponse.json({error:'Invalid filter'},{status:400});
 let query:Query=adminDb.collection('academicCertificatesV12');
 if(student)query=query.where('studentId','==',student);
 if(standard)query=query.where('standard','==',Number(standard));
 if(status)query=query.where('status','==',status);
 query=query.orderBy(FieldPath.documentId());
 if(cursor)query=query.startAfter(cursor);
 const snapshot=await query.limit(51).get();
 const page=snapshot.docs.slice(0,50);
 const docs=page.filter(d=>d.data().recordKind!=='CHAMPION_LOCK');
 return NextResponse.json({items:docs.map(d=>{const r=d.data();return {id:d.id,studentId:r.studentId,standard:r.standard,type:r.type,status:r.status,issuedAt:r.issuedAt,revokedAt:r.revokedAt??null,revokedBy:r.revokedBy??null,revocationReason:r.revocationReason??null};}),nextCursor:snapshot.size>50?page[49].id:null},{headers:{'Cache-Control':'no-store'}});
 }catch(error){if(error instanceof RequestAuthError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:'Unable to list certificates'},{status:500});}
}
