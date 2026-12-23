import {NextResponse} from 'next/server';
import {readReferralBonusPolicy} from '@/lib/referral-bonus-policy-server';
export const dynamic='force-dynamic';
export async function GET(){try{return NextResponse.json(await readReferralBonusPolicy(),{headers:{'Cache-Control':'no-store'}})}catch{return NextResponse.json({error:'Referral policy unavailable'},{status:503});}}
