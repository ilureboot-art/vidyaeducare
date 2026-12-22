import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {activeParent} from '@/lib/quiz-clash-access-policy';
import {chapterTitle} from '@/lib/academic-v122';
import type {Source} from '@/lib/mixed-v122';

export async function GET(req:NextRequest){
  try{
    const {uid}=await verifyRequester(req);
    const id=req.nextUrl.searchParams.get('studentId')??'';
    if(!/^[\w-]{1,128}$/.test(id)) throw new RequestAuthError('Invalid student',400);
    const rows=await adminDb.runTransaction(async tx=>{
      const child=(await tx.get(adminDb.collection('students').doc(id))).data();
      if(!child||child.parentId!==uid||child.archived||!child.academic?.standard||
        !activeParent((await tx.get(adminDb.collection('users').doc(uid))).data()))
        throw new RequestAuthError('Unavailable',404);
      const events=await tx.get(adminDb.collection('quizClashTournaments').where('standard','==',child.academic.standard));
      const now=Date.now();
      const output=[];
      for(const event of events.docs){
        const draft=event.data();
        if(draft.status!=='PUBLISHED'||draft.published!==true||draft.cancelled||draft.approval!=='APPROVED'||
          !draft.frozenRevision||draft.revision!==draft.frozenRevision||!(Date.parse(draft.closesAt)>now)) continue;
        const frozen=(await tx.get(event.ref.collection('curriculumRevisions').doc(draft.frozenRevision))).data();
        if(!frozen||!frozen.digest||frozen.digest!==draft.curriculumDigest||frozen.scope.id!==event.id||
          frozen.scope.standard!==child.academic.standard||frozen.scope.start!==Date.parse(draft.dateTime)) continue;
        if(frozen.endsAt!==Date.parse(draft.closesAt)) continue;
        output.push({id:event.id,end:frozen.endsAt,admission:process.env.ENABLE_V122_QUIZ_ADMISSION==='1',start:frozen.scope.start,revision:draft.frozenRevision,
          references:frozen.references.map((s:Source)=>({
            mock:s.id,set:s.testSetId,date:s.originalDate,
            title:chapterTitle({testSetName:s.subject,chapters:s.chapters},child.academic.language)
          }))});
      }
      return output.sort((a,b)=>a.start-b.start);
    },{readOnly:true});
    return NextResponse.json({rows},{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){
    return NextResponse.json({error:'Curriculum unavailable'},{status:e instanceof RequestAuthError?e.status:503});
  }
}
