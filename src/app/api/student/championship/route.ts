import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
import {activeParent} from '@/lib/quiz-clash-access-policy';

export async function GET(req:NextRequest){
  try{
    const {uid}=await verifyRequester(req);
    const id=req.nextUrl.searchParams.get('studentId')??'';
    const scope=req.nextUrl.searchParams.get('scope')??'';
    if(!/^[\w-]{1,128}$/.test(id)||!/^20\d\d-(?:[4-9]|1[012])$/.test(scope)) throw new RequestAuthError('Invalid input',400);
    const result=await adminDb.runTransaction(async tx=>{
      const student=(await tx.get(adminDb.collection('students').doc(id))).data();
      if(student?.parentId!==uid||!activeParent((await tx.get(adminDb.collection('users').doc(uid))).data()))
        throw new RequestAuthError('Unavailable',404);
      const root=adminDb.collection('annualChampionships').doc(scope);
      const revision=(await tx.get(root)).get('publishedRevision');
      if(!revision) return null;
      const report=(await tx.get(root.collection('proposals').doc(revision).collection('reports').doc('ranking'))).data();
      if(report?.owners?.[id]!==uid) return null;
      const own=(r:{studentId:string})=>r.studentId===id;
      return {revision,standing:report!.ranking.standings.find(own),topRank:report!.ranking.toppers.find(own)?.rank??null,
        champion:report!.ranking.champions.some(own)};
    },{readOnly:true});
    return NextResponse.json({result},{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){
    return NextResponse.json({error:'Unavailable'},{status:e instanceof RequestAuthError?e.status:503});
  }
}
