import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {activeParent,competitionStandard} from '@/lib/quiz-clash-access-policy';
import {globalGKAdmission,scopedSummerEventAllowed,scopedSummerSnapshotAllowed} from '@/lib/summer-gk-admission';
import {seasonalAttempts} from '@/lib/quiz-session-store';

export async function GET(req:NextRequest){
 try{
  const actor=await verifyRequester(req);
  const id=req.nextUrl.searchParams.get('studentId')||'';
  if(!/^[\w-]{1,128}$/.test(id))throw new RequestAuthError('Invalid student',400);
  const child=(await adminDb.collection('students').doc(id).get()).data();
  const grade=competitionStandard(child?.academic?.standard);
  if(!grade||!child||child.parentId!==actor.uid||child.archived||!activeParent((await adminDb.collection('users').doc(actor.uid).get()).data()))throw new RequestAuthError('Forbidden',403);
  const events=await adminDb.collection('quizClashGKEvents').where('standard','==',grade+'th').get();
  const eventId=req.nextUrl.searchParams.get('eventId');
  const visible=events.docs.filter(d=>d.get('published')&&!d.get('cancelled'));
  const headers={'Cache-Control':'private, no-store'};
  if(!eventId){
   const broad=globalGKAdmission();
   const scoped=visible.filter(d=>!broad&&scopedSummerEventAllowed(d.id,d.data()));
   const revisions=scoped.length?await adminDb.getAll(...scoped.map(d=>d.ref.collection('curriculumRevisions').doc(d.get('frozenRevision')))):[];
   const admitted=new Set(scoped.filter((d,i)=>scopedSummerSnapshotAllowed(d.id,d.data(),revisions[i].data())).map(d=>d.id));
   return NextResponse.json(visible.map(d=>({id:d.id,start:d.get('start'),end:d.get('end'),access:d.get('accessCategory'),competitionMode:d.get('competitionMode')??'GK_WEEKLY_LEGACY',revision:d.get('frozenRevision'),admission:broad||admitted.has(d.id)})),{headers});
  }
  if(!visible.some(d=>d.id===eventId&&d.get('end')<=Date.now()))throw new RequestAuthError('Unavailable',409);
  const attempts=await seasonalAttempts.where('eventId','==',eventId).get();
  if(attempts.docs.some(d=>d.get('state.status')!=='FINALIZED'))throw new RequestAuthError('Pending',409);
  const rows=attempts.docs.map(d=>({mine:d.get('studentId')===id,score:d.get('result.score'),ms:d.get('result.durationMs')}))
   .sort((a,b)=>b.score-a.score||a.ms-b.ms);
  let rank=0;
  return NextResponse.json(rows.map((r,i)=>{
   if(!i||rows[i-1].score!==r.score||rows[i-1].ms!==r.ms)rank=i+1;
   return {...r,rank,qualifyingScore:r.score>=21};
  }),{headers});
 }catch(e){return NextResponse.json({error:'GK unavailable'},{status:e instanceof RequestAuthError?e.status:503});}
}
