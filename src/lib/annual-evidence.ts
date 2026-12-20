import {academicOnly} from './season';
import {adminDb} from '@/firebase/admin-init';
import {RequestAuthError} from '@/lib/server-auth';
import {competitionStandard} from '@/lib/quiz-clash-access-policy';
import {validPair} from '@/lib/academic-v122';
import {annualPreview,type Result,type Rules} from '@/lib/annual-v122';
import type {Question} from '@/lib/question-bank';
import type {Transaction} from 'firebase-admin/firestore';

const reject=(id:string)=>new RequestAuthError('Unverified annual evidence for '+id,409);
export async function annualEvidence(tx:Transaction,rules:Rules){
  const from=Date.parse(rules.year+'-06-01T00:00:00+05:30');
  const end=Date.parse((rules.year+1)+'-04-01T00:00:00+05:30');
  const rows:Result[]=[];
  const events=async (collection:string)=>{
    const records=await tx.get(adminDb.collection(collection).where('standard','in',[rules.standard+'th',String(rules.standard),rules.standard]));
    return records.docs.filter(d=>{
      const time=Date.parse(d.get('dateTime'));
      return academicOnly(d.data())&&time>=from&&time<end&&!d.get('cancelled')&&d.get('status')!=='CANCELLED';
    });
  };
  for(const event of await events('scheduledTests')){
    const s=event.data();
    if(!s.published||s.status!=='COMPLETED'||s.approval!=='APPROVED'){
      if(rules.mockWeight) throw reject(event.id);
      continue;
    }
    const set=(await tx.get(adminDb.collection('testSets').doc(s.testSetId))).data();
    const questions:Question[]=set?.questions??[];
    if(!set||!s.revision||set.academicRevision!==s.revision||set.approval!=='APPROVED'||questions.length!==25||
      new Set(questions.map(q=>q.id)).size!==25||questions.some(q=>!validPair(q))) throw reject(event.id);
    const results=await tx.get(adminDb.collection('testResults').where('testId','==',event.id));
    for(const result of results.docs){
      const row=result.data();
      if(!academicOnly(row)) continue;
      if(row.isLive!==true) continue;
      const created=result.createTime.toMillis(),start=Date.parse(s.dateTime);
      if(created<start||created>=(s.closesAt?Date.parse(s.closesAt):start+s.duration*60000)) throw reject(result.id);
      const score=questions.filter(q=>row.answers?.[q.id]?.en===q.correctAnswer.en&&row.answers?.[q.id]?.mr===q.correctAnswer.mr).length;
      if(score!==row.rawScore||row.totalQuestions!==25) throw reject(result.id);
      rows.push({year:rules.year,standard:rules.standard,studentId:row.studentId,eventId:event.id,
        subject:s.subject,kind:'mock',score,finalized:true,eligible:true});
    }
  }
  for(const event of await events('quizClashTournaments')){
    const s=event.data();
    if(!s.published||!s.frozenRevision||!(Date.parse(s.closesAt)<=Date.now())){
      if(rules.quizWeight) throw reject(event.id);
      continue;
    }
    const attempts=await tx.get(adminDb.collection('quizClashAttemptsV122').where('eventId','==',event.id));
    for(const attempt of attempts.docs){
      const row=attempt.data();
      if(!academicOnly(row)) continue;
      if(row.state?.status!=='FINALIZED'||row.digest!==s.curriculumDigest||row.revision!==s.frozenRevision||
        row.result?.max!==25) throw reject(attempt.id);
      rows.push({year:rules.year,standard:rules.standard,studentId:row.studentId,eventId:event.id,
        subject:'Mixed',kind:'quiz',score:row.result.score,finalized:true,eligible:true});
    }
  }
  if(!rows.length||(rules.mockWeight&&!rows.some(r=>r.kind==='mock'))||(rules.quizWeight&&!rows.some(r=>r.kind==='quiz')))
    throw new RequestAuthError('Missing weighted assessment results',409);
  const owners:Record<string,string>=Object.create(null);
  for(const id of new Set(rows.map(r=>r.studentId))){
    if(!/^[\w-]{1,128}$/.test(id)) throw reject('student');
    const child=(await tx.get(adminDb.collection('students').doc(id))).data();
    if(!child?.parentId)throw reject(id);
    const history=(await tx.get(adminDb.collection('students').doc(id).collection('academicPromotions').doc(String(rules.year)))).data();
    const grade=history?.status==='VERIFIED'?history.previous?.standard:child.academic?.standard;
    if(competitionStandard(grade)!==rules.standard)throw reject(id);
    owners[id]=child.parentId;
  }
  return {ranking:annualPreview(rules,rows),owners,rows};
}
