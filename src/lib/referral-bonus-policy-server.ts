import {adminDb} from '@/firebase/admin-init';
import {FieldValue} from 'firebase-admin/firestore';
import {REFERRAL_POLICY_COLLECTION,REFERRAL_POLICY_ID,parseReferralBonusPolicy,type ReferralBonusMode,type ReferralBonusPolicy} from './referral-bonus-policy';
const policyRef=()=>adminDb.collection(REFERRAL_POLICY_COLLECTION).doc(REFERRAL_POLICY_ID);
export async function readReferralBonusPolicy(tx?: FirebaseFirestore.Transaction):Promise<ReferralBonusPolicy>{
  const snap=tx?await tx.get(policyRef()):await policyRef().get();
  return parseReferralBonusPolicy(snap.exists,snap.data());
}
export async function setReferralBonusPolicy(mode:ReferralBonusMode,expectedVersion:number,actorUid:string):Promise<ReferralBonusPolicy|null>{
  return adminDb.runTransaction(async tx=>{
    const before=await readReferralBonusPolicy(tx);
    if(before.version!==expectedVersion)return null;
    if(before.mode===mode)return before;
    const next={mode,version:before.version+1};
    tx.set(policyRef(),{...next,updatedBy:actorUid,updatedAt:FieldValue.serverTimestamp()});
    tx.create(adminDb.collection('adminAuditLogs').doc(),{action:'REFERRAL_BONUS_POLICY_CHANGED',actorUid,previousMode:before.mode,mode,version:next.version,createdAt:FieldValue.serverTimestamp()});
    return next;
  });
}
