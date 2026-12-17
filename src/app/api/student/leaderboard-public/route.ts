import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
import {createHash} from 'node:crypto';

// Public-ranking projection intentionally excludes names, parent IDs,
// student document IDs, profile photos, answer choices and reward claims.
export async function GET(req:NextRequest){
 try{
  await verifyRequester(req);
  const snap=await adminDb.collection('leaderboard').limit(2000).get();
  const rows=snap.docs.flatMap(doc=>{
   const data=doc.data();
   if(data.rankingEligible!==true||typeof data.testId!=='string'||!data.testId||
      typeof data.studentId!=='string'||!data.studentId)return [];
   const totalQuestions=data.totalQuestions;
   const score=data.score;
   if(!Number.isInteger(score)||!Number.isInteger(totalQuestions)||totalQuestions<1||
      score<0||score>totalQuestions)return [];
   const digest=createHash('sha256').update(doc.id+':'+data.studentId).digest('hex').slice(0,12);
   const studentKey=createHash('sha256').update(data.studentId).digest('hex').slice(0,16);
   return [{
     id:digest,studentId:studentKey,testId:data.testId,name:'Student '+digest.slice(0,5),
     avatar:'S',score,accuracy:score*100/totalQuestions,totalQuestions,
     time:typeof data.time==='string'?data.time:'00:00',
     createdAt:typeof data.createdAt==='string'?data.createdAt:typeof data.date==='string'?data.date:'',
     accessType:'REDACTED',rankingEligible:true,
     monthlyCashPrizeEligible:data.monthlyCashPrizeEligible===true,
   }];
  });
  return NextResponse.json({rows},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){
  return NextResponse.json({error:'Leaderboard unavailable'},{status:error instanceof RequestAuthError?error.status:503,headers:{'Cache-Control':'private, no-store'}});
 }
}
