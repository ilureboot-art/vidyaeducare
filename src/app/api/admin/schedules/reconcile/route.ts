import {NextRequest,NextResponse} from 'next/server';
import {FieldValue,Timestamp} from 'firebase-admin/firestore';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
import {annualMockRows} from '@/lib/academic-v122';
import {parseIstDateTime} from '@/lib/bulk-test-schedule';
import type {TestSet} from '@/lib/question-bank';
import {S45_SHARED_SCOPE,S45_SHARED_MEDIUMS,sharedSubjectId} from '@/lib/shared-mock-scope';
import {exactSharedReviewedBank,exactSharedAudit} from '@/lib/shared-mock-reviewed-bank';

const id=z.string().regex(/^[\w-]{1,150}$/);
const plan=z.object({year:z.number().int().min(2000).max(2099),ids:z.array(id).length(20),
  subjectId:id,medium:z.enum(['Marathi','English','Semi-English']),close:z.string(),start:z.string(),
  confirm:z.string().length(64).optional(),shared:z.boolean().optional()});
const blocked=(message:string)=>new RequestAuthError(message,409);
export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const params=plan.parse(await req.json());
    const {year,ids,close,start,subjectId,medium,confirm,shared}=params;
    const audit=adminDb.collection('adminAuditLogs').doc();
    const schedules=adminDb.collection('scheduledTests');
    const result=await adminDb.runTransaction(async tx=>{
      const docs=await tx.getAll(...ids.map(key=>adminDb.collection('testSets').doc(key)));
      const sets=docs.map(d=>({...d.data(),id:d.id} as TestSet & {academicRevision?:string;medium?:string}));
      let allocation;
      try{allocation=annualMockRows(year,sets,start);}
      catch(e){throw blocked(e instanceof Error?e.message:'Invalid annual allocation');}
      const first=sets[0];
      if(shared){
        if(year!==2027||medium!=='Marathi'||sharedSubjectId(first.subject)!==subjectId||
           !sets.every(exactSharedReviewedBank)) throw blocked('Shared publication requires 20 exact reviewed Std 4/5 paid banks for 2027-28.');
        const reviewed=sets.map(s=>s as unknown as Parameters<typeof exactSharedAudit>[0]&{academicRevision:string});
        const revisions=await tx.getAll(...reviewed.map(s=>adminDb.collection('adminAuditLogs').doc(s.academicRevision)));
        if(revisions.some((r,i)=>!exactSharedAudit(reviewed[i],r.data())))throw blocked('Reviewed academic revision evidence is incomplete.');
        if(confirm){
          const freeze=(await tx.get(adminDb.doc('configs/legacyAdmissionFreezeV122'))).data();
          if(!freeze||freeze.ownerNoActiveSessionsAttested!==true||freeze.ownerPracticeCutoffAcknowledged!==true||
             typeof freeze.submissionDeadline?.toMillis!=='function'||freeze.submissionDeadline.toMillis()>Date.now())
            throw blocked('Verified legacy drain evidence is required.');
        }
      }
      const existing=await tx.get(schedules.where('standard','==',first.standard));
      const from=Date.parse(year+'-06-01T00:00:00+05:30'),until=Date.parse((year+1)+'-04-01T00:00:00+05:30');
      const same=existing.docs.filter(d=>d.get('board')===first.board&&d.get('subject')===first.subject&&
        (shared||!d.get('medium')||d.get('medium')===medium)&&d.get('status')!=='CANCELLED'&&Date.parse(d.get('dateTime'))>=from&&Date.parse(d.get('dateTime'))<until);
      if(same.some(d=>!ids.includes(d.get('testSetId')))) throw blocked('Other sessions exist for this subject. Reconcile all IDs before adding dates.');
      const now=Date.now();
      const changes=[];
      for(const [i,row] of allocation.entries()){
        const set=sets[i];
        const matches=same.filter(d=>d.get('testSetId')===set.id);
        if(matches.length>1) throw blocked('Duplicate schedule for '+set.id);
        const old=matches[0];
        if(shared&&old&&old.get('sharedAcademicScope')!==S45_SHARED_SCOPE)throw blocked('Existing medium-specific session must not be replaced '+old.id);
        const dateTime=parseIstDateTime(row.date,start)!;
        const closesAt=parseIstDateTime(row.date,close);
        if(!closesAt||Date.parse(closesAt)-Date.parse(dateTime)<=1200000) throw blocked('Allow at least 20 minutes plus a positive entry window.');
        if(shared){
          const fromMs=Date.parse(dateTime),toMs=Date.parse(closesAt);
          for(const other of existing.docs){
            if(other.id===old?.id||other.get('board')!==first.board||other.get('status')==='CANCELLED'||other.get('cancelled')===true)continue;
            const otherStart=Date.parse(other.get('dateTime'));
            if(!Number.isFinite(otherStart)||otherStart<from||otherStart>=until)continue;
            const duration=Number(other.get('duration'));
            const explicit=Date.parse(other.get('closesAt'));
            if(!Number.isFinite(explicit)&&(!Number.isInteger(duration)||duration<1||duration>300))throw blocked('Unverified assessment window '+other.id);
            const otherEnd=Math.max(Number.isFinite(explicit)?explicit:0,otherStart+(Number.isFinite(duration)?duration:0)*60000);
            if(otherStart<toMs&&fromMs<otherEnd)throw blocked('Overlapping assessment window '+other.id);
          }
          if(old){
            if(old.get('dateTime')!==dateTime||old.get('closesAt')!==closesAt||old.get('revision')!==set.academicRevision)
              throw blocked('Existing shared session requires separate explicit reconciliation '+old.id);
            changes.push({id:old.id,setId:set.id,status:'PRESERVE',before:old.get('dateTime'),after:null});
            continue;
          }
        }
        if(old&&Date.parse(old.get('dateTime'))<=now){
          if(Date.parse(dateTime)>now) throw blocked('Historical set would be reused '+set.id);
          changes.push({id:old.id,setId:set.id,status:'PRESERVE',before:old.get('dateTime'),after:null});
          continue;
        }
        if(Date.parse(dateTime)<=now) throw blocked('Missing historical slot '+row.date+'. Supply the actual historic allocation.');
        if(!set.academicRevision||set.medium!==medium)
          throw blocked('Verify academic revision and medium for '+set.id);
        const stableId='mock_'+createHash('sha256').update(JSON.stringify([year,shared?S45_SHARED_SCOPE:medium,set.id])).digest('hex');
        const sessionId=old?.id??stableId;
        if(!old&&(await tx.get(schedules.doc(sessionId))).exists) throw blocked('ID conflict '+sessionId);
        if(old&&(old.get('activeAttempts')||old.get('startsAt')?.toMillis?.()<=now||
          !['','SCHEDULED','PUBLISHED','DRAFT'].includes(String(old.get('status')??'').toUpperCase()))) throw blocked('Protected session '+sessionId);
        for(const collection of ['testResults','leaderboard','testAttempts']){
          const found=await tx.get(adminDb.collection(collection).where('testId','==',sessionId).limit(1));
          if(!found.empty) throw blocked('Existing participation for '+sessionId);
        }
        const after={id:sessionId,testSetId:set.id,testSetName:set.name,subject:set.subject,subjectId,board:set.board,
          standard:set.standard,medium,chapters:set.chapters!,setNumber:set.setNumber!,approval:'APPROVED',
          accessCategory:set.accessCategory!,revision:set.academicRevision,questionCount:25,maxMarks:25,duration:20,
          dateTime,closesAt,v122:true,published:true,status:'PUBLISHED',...(shared?{sharedAcademicScope:S45_SHARED_SCOPE,supportedMediums:[...S45_SHARED_MEDIUMS]}:{}),originalDate:old?.get('originalDate')??old?.get('dateTime')??dateTime};
        changes.push({id:sessionId,setId:set.id,status:old?'RESCHEDULE':'CREATE',before:old?.get('dateTime')??null,
          previousDuration:old?.get('duration')??null,version:old?.updateTime.toDate().toISOString()??null,after});
      }
      const digest=createHash('sha256').update(JSON.stringify([changes,docs.map(d=>d.updateTime?.toMillis())])).digest('hex');
      if(confirm){
        if((shared?process.env.ENABLE_V122_SHARED_S45_MIGRATION:process.env.ENABLE_V122_MIGRATION)!=='1') throw blocked('Migration is on release hold.');
        if(confirm!==digest) throw blocked('Inventory changed. Review a new preview.');
        for(const item of changes){
          if(!item.after) continue;
          const after=item.after;
          if(Date.parse(after.dateTime)<=Date.now()) throw blocked('An assessment is starting.');
          tx.set(schedules.doc(item.id),{...after,startsAt:Timestamp.fromDate(new Date(after.dateTime)),
            availabilityEndsAt:Timestamp.fromDate(new Date(after.closesAt)),updatedAt:FieldValue.serverTimestamp(),lastModifiedBy:actor.uid},{merge:true});
        }
        tx.create(audit,{action:'reconcile_annual_mocks',actorUid:actor.uid,entityId:digest,changes,createdAt:FieldValue.serverTimestamp()});
      }
      return {changes,digest,dryRun:!confirm};
    });
    return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Invalid mapping or unavailable inventory'},
      {status:e instanceof RequestAuthError?e.status:e instanceof z.ZodError?400:503});
  }
}
