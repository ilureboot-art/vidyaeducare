import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { inventory } from '@/lib/academic-v122';
import type { TestSet } from '@/lib/question-bank';

export async function GET(request:NextRequest){
  try{
    await verifyRequester(request,true);
    const year=Number(request.nextUrl.searchParams.get('year'));
    if(!Number.isInteger(year)||year<2000||year>2099) throw new RequestAuthError('Invalid year',400);
    const report=await adminDb.runTransaction(async tx=>{
      const [sets,mocks,quizzes,results,ranks]=await Promise.all([
        tx.get(adminDb.collection('testSets')),tx.get(adminDb.collection('scheduledTests')),
        tx.get(adminDb.collection('quizClashTournaments')),
        tx.get(adminDb.collection('testResults').select('testId')),
        tx.get(adminDb.collection('leaderboard').select('testId'))
      ]);
      const rows=(snapshot:typeof mocks,kind:'mock'|'quiz')=>snapshot.docs.map(d=>{
        const data=d.data();
        return {id:d.id,kind,standard:data.standard,board:data.board,subject:data.subject,
          testSetId:data.testSetId,status:data.status,activeAttempts:data.activeAttempts,
          dateTime:data.dateTime??data.startsAt?.toDate?.()?.toISOString(),duration:data.duration,closesAt:data.closesAt};
      });
      return inventory(year,sets.docs.map(d=>({...d.data(),id:d.id} as TestSet)),
        [...rows(mocks,'mock'),...rows(quizzes,'quiz')],
        new Set([...results.docs,...ranks.docs].map(d=>'mock/'+d.get('testId'))),Date.now());
    },{readOnly:true});
    return NextResponse.json(report,{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Inventory unavailable'},
      {status:e instanceof RequestAuthError?e.status:503});
  }
}
