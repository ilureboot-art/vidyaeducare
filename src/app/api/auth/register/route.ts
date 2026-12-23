import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/firebase/admin-init';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { REGISTRATION_REFERRAL_AMOUNT } from '@/lib/registration-referral-promotion';
import { readReferralBonusPolicy } from '@/lib/referral-bonus-policy-server';
import { allowsRegistrationBonus, allowsLegacyBonus } from '@/lib/referral-bonus-policy';
import { resolveReferralCode } from '@/lib/referral-code';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    let identity;
    try { identity = await adminAuth.verifyIdToken(token); } catch { return NextResponse.json({error:'Unauthorized'}, {status:401}); }
    const body = await request.json();
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 150 || typeof body.phone !== 'string' || body.phone.length > 25) return NextResponse.json({error:'Invalid registration details.'},{status:400});
    const email = identity.email?.trim().toLowerCase();
    if (!email) return NextResponse.json({error:'An email-based account is required.'},{status:400});
    const uid = identity.uid;
    const userRef = adminDb.collection('users').doc(uid);
    const emailRef = adminDb.collection('referralRegistrationIdentities').doc(createHash('sha256').update(email).digest('hex'));
    const claimRef = adminDb.collection('referralRewardClaims').doc(uid);
    const result = await adminDb.runTransaction(async tx => {
      const walletRef = adminDb.collection('wallets').doc(uid), boltRef = adminDb.collection('referbolt').doc(uid);
      const [existing, wallet, bolt, identityClaim, claim] = await Promise.all([tx.get(userRef),tx.get(walletRef),tx.get(boltRef),tx.get(emailRef),tx.get(claimRef)]);
      if (existing.exists) return {alreadyRegistered:true,rewardStatus:existing.data()?.referralRewardStatus || 'NOT_APPLICABLE'};
      const referral = await resolveReferralCode(body.referralCode, uid, tx);
      const refWalletRef = referral ? adminDb.collection('wallets').doc(referral.uid) : null;
      const refWallet = refWalletRef ? await tx.get(refWalletRef) : null;
      const policy = await readReferralBonusPolicy(tx);
      const credit = allowsRegistrationBonus(policy.mode) && !!referral && !identityClaim.exists && !claim.exists;
      if (credit && (!refWallet?.exists || typeof refWallet.data()?.balance !== 'number' || !Number.isFinite(refWallet.data()?.balance) || refWallet.data()!.balance < 0)) throw new Error('Referral wallet is unavailable. Please contact support.');
      const code = wallet.data()?.referralCode || `REF${uid.toUpperCase()}`;
      const rewardStatus = credit ? 'CREDITED' : referral && allowsLegacyBonus(policy.mode) && !identityClaim.exists && !claim.exists ? 'PENDING_SUBSCRIPTION' : 'NOT_APPLICABLE';
      tx.create(userRef,{id:uid,name:body.name.trim(),email:identity.email,phone:body.phone.trim(),joinDate:new Date().toISOString(),status:'Active',referredBy:referral?.uid || null,referralRewardStatus:rewardStatus,createdAt:FieldValue.serverTimestamp()});
      if (!wallet.exists) tx.create(walletRef,{balance:0,coins:50,referralCode:code});
      if (!bolt.exists) tx.create(boltRef,{isSubscribed:false,referralCode:code,totalCommissions:0,totalReferrals:0,cycleProgress:0,cycleGoal:3,autoRenew:false,referralHistory:[]});
      if (!identityClaim.exists) tx.create(emailRef,{uid,createdAt:FieldValue.serverTimestamp()});
      if (credit && referral && refWalletRef && refWallet) {
        const amount = REGISTRATION_REFERRAL_AMOUNT;
        const transactionId = `registration_referral_${uid}`;
        tx.update(refWalletRef,{balance:refWallet.data()!.balance + amount});
        tx.create(claimRef,{buyerUid:uid,referrerUid:referral.uid,amount,recipientCount:1,trigger:'REGISTRATION',transactionId,status:'CREDITED',createdAt:FieldValue.serverTimestamp()});
        tx.create(adminDb.collection('transactions').doc(transactionId),{user:referral.uid,amount,type:'Registration Referral Bonus',status:'Completed',description:'New account registration referral reward',date:FieldValue.serverTimestamp()});
        tx.create(adminDb.collection('notifications').doc(transactionId),{userId:referral.uid,type:'referral_reward',message:'₹5 credited for a new registration using your Referral / IBA code.',status:'unread',timestamp:FieldValue.serverTimestamp(),actionUrl:'/wallet'});
        tx.create(adminDb.collection('adminAuditLogs').doc(transactionId),{action:'REGISTRATION_REFERRAL_REWARD_CREDITED',actorUid:uid,buyerUid:uid,referrerUid:referral.uid,amount,transactionId,createdAt:FieldValue.serverTimestamp()});
      }
      return {alreadyRegistered:false,rewardStatus};
    });
    return NextResponse.json({success:true,...result});
  } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:'Registration failed.'},{status:400}); }
}
