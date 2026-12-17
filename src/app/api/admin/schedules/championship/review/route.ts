import {NextRequest,NextResponse} from 'next/server';
import {FieldValue} from 'firebase-admin/firestore';
import {createHash} from 'node:crypto';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {annualEvidence} from '@/lib/annual-evidence';
import {annualCredit,type Rules} from '@/lib/annual-v122';
import {z} from 'zod';

const code=z.string().regex(/^[\w-]{1,128}$/);
const input=z.object({year:z.number().int().min(2000).max(2099),standard:z.number().int().min(4).max(10),
  revision:code,action:z.enum(['inspect','approveRules','calculate','approveResults','publish','approveReward','allocate']),
  digest:z.string().optional(),studentId:code.optional()});
const conflict=(message:string)=>new RequestAuthError(message,409);
export async function POST(req:NextRequest){
  try{
    const actor=await verifyRequester(req,true);
    const {year,standard,revision,action,digest,studentId}=input.parse(await req.json());
    if(['allocate','approveReward'].includes(action)&&!actor.permissions.includes('payments'))
      throw new RequestAuthError('Finance approval required',403);
    const scope=year+'-'+standard;
    const root=adminDb.collection('annualChampionships').doc(scope);
    const ref=root.collection('proposals').doc(revision);
    const audit=adminDb.collection('adminAuditLogs').doc();
    const result=await adminDb.runTransaction(async tx=>{
      const config=(await tx.get(ref)).data();
      if(!config||config.year!==year||config.standard!==standard||config.revision!==revision)
        throw conflict('Unknown year, standard or revision');
      const stamp=FieldValue.serverTimestamp();
      const entry={actorUid:actor.uid,entityId:scope,revision,action:'annual_'+action,createdAt:stamp};
      const snapshot=ref.collection('reports').doc('ranking');
      const report=(await tx.get(snapshot)).data();
      if(action==='inspect') return {config,report:report?.ranking??null,digest:report?.digest??null};
      if(action==='approveRules'){
        if(config.status!=='DRAFT'||config.approved) throw conflict('A draft is required');
        tx.update(ref,{approved:true,status:'APPROVED',approvedBy:actor.uid});
      }else if(action==='allocate'||action==='approveReward'){
        const active=(await tx.get(root)).data();
        if(!config.published||active?.publishedRevision!==revision||!report||report.digest!==digest||
           !['certificate','cash'].includes(config.rewardType)) throw conflict('Review the published reward configuration');
        if(action==='approveReward'){
          if(config.rewardApproved) throw conflict('Reward already approved');
          tx.update(ref,{rewardApproved:true,rewardApprovedBy:actor.uid,rewardDigest:digest});
        }else{
          if(!config.rewardApproved||config.rewardDigest!==digest||!studentId||
            !report.ranking.toppers.some((s:{studentId:string})=>s.studentId===studentId))
            throw conflict('Approved reward and eligible topper required');
          const id=createHash('sha256').update('annual:'+scope+':'+studentId).digest('hex');
          const claim=root.collection('claims').doc(id);
          const transaction=adminDb.collection('transactions').doc('annual_'+id);
          if((await tx.get(claim)).exists||(await tx.get(transaction)).exists) throw conflict('Already allocated for this student and year');
          const user=report.owners[studentId];
          const child=(await tx.get(adminDb.collection('students').doc(studentId))).data();
          if(!user||child?.parentId!==user) throw conflict('Student ownership changed');
          if(config.rewardType==='cash'){
            if(process.env.ENABLE_V122_ANNUAL_CREDIT!=='1') throw conflict('Annual cash allocation is on release hold');
            const wallet=adminDb.collection('wallets').doc(user);
            const before=(await tx.get(wallet)).get('balance');
            const after=annualCredit(before,config.amountPaise);
            tx.update(wallet,{balance:after});
            tx.create(transaction,{user,studentId,type:'annual_reward',status:'Completed',amount:config.amountPaise/100,
              date:new Date().toISOString(),balanceBefore:before,balanceAfter:after,scope,revision,createdAt:stamp});
          }
          tx.create(claim,{...entry,studentId,user,rewardType:config.rewardType,amountPaise:config.amountPaise,digest});
        }
      }else{
        if(!config.approved||config.published) throw conflict('An approved unpublished revision is required');
        const evidence=await annualEvidence(tx,config as Rules);
        const hash=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
        if(action==='calculate'){
          if(report) throw conflict('Use a fresh revision to recalculate');
          tx.create(snapshot,{ranking:evidence.ranking,owners:evidence.owners,digest:hash,createdAt:stamp});
          tx.update(ref,{status:'REVIEW'});
          tx.create(audit,{...entry,digest:hash});
          return {digest:hash,report:evidence.ranking};
        }
        if(!report||report.digest!==hash||digest!==hash||evidence.ranking.requiresDecision||
          !evidence.ranking.champions.length) throw conflict('Review changed results, eligibility or unresolved ties');
        if(action==='approveResults'){
          if(config.status!=='REVIEW') throw conflict('Result review required');
          tx.update(ref,{status:'RESULTS_APPROVED',resultsApprovedBy:actor.uid});
        }else{
          if(config.status!=='RESULTS_APPROVED'||Date.now()<Date.parse((year+1)+'-04-01T00:00:00+05:30'))
            throw conflict('Publish approved results after March ends');
          const previous=(await tx.get(root)).get('publishedRevision');
          tx.set(root,{publishedRevision:revision,previousRevision:previous??null,publishedAt:stamp},{merge:true});
          tx.update(ref,{status:'PUBLISHED',published:true,publishedBy:actor.uid});
        }
      }
      tx.create(audit,{...entry,digest:digest??null,studentId:studentId??null});
      return {completed:action,revision};
    });
    return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Unable to verify championship request'},
      {status:e instanceof RequestAuthError?e.status:e instanceof z.ZodError?400:503});
  }
}
