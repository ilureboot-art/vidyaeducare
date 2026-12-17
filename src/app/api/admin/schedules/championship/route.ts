import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {adminDb} from '@/firebase/admin-init';
import {FieldValue} from 'firebase-admin/firestore';
import {RequestAuthError,verifyRequester} from '@/lib/server-auth';

const percent=z.number().min(0).max(100);
const proposal=z.object({
  year:z.number().int().min(2000).max(2099),standard:z.number().int().min(4).max(10),
  minParticipation:z.number().int().positive(),qualifyingPercent:percent,
  mockWeight:percent,quizWeight:percent,top:z.number().int().positive(),
  tie:z.enum(['shared','participation']),method:z.enum(['weighted_mean','equal_subject_mean']),
  champion:z.enum(['all_first','single_first']),
  rewardType:z.enum(['none','certificate','cash']),amountPaise:z.number().int().safe().nonnegative(),
  eligibility:z.string().trim().min(1).max(500)
}).strict().refine(r=>r.mockWeight+r.quizWeight===100&&((r.rewardType==='cash')===(r.amountPaise>0)));

export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const parsed=proposal.safeParse(await req.json());
    if(!parsed.success) throw new RequestAuthError('Check required fields, total weight and proposed reward.',400);
    const rules=parsed.data;
    if(rules.rewardType!=='none'&&!actor.permissions.includes('payments'))
      throw new RequestAuthError('Reward proposals require finance permission.',403);
    const scope=rules.year+'-'+rules.standard;
    const root=adminDb.collection('annualChampionships').doc(scope);
    const revision=root.collection('proposals').doc();
    const audit=adminDb.collection('adminAuditLogs').doc();
    const createdAt=FieldValue.serverTimestamp();
    const batch=adminDb.batch();
    batch.create(revision,{...rules,revision:revision.id,actorUid:actor.uid,createdAt,
      approved:false,rewardApproved:false,published:false,status:'DRAFT'});
    batch.create(audit,{action:'annual_proposal',actorUid:actor.uid,entityId:scope,revision:revision.id,createdAt});
    await batch.commit();
    return NextResponse.json({revision:revision.id,status:'DRAFT'});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to save proposal'},
      {status:e instanceof RequestAuthError?e.status:503});
  }
}
