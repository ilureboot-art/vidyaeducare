import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {isReferralBonusMode} from '@/lib/referral-bonus-policy';
import {readReferralBonusPolicy,setReferralBonusPolicy} from '@/lib/referral-bonus-policy-server';
export const dynamic='force-dynamic';
async function requirePolicyAdmin(req:NextRequest){
 const admin=await verifyRequester(req,true);
 if(!admin.permissions.includes('configuration')||!admin.permissions.includes('payments'))throw new RequestAuthError('Configuration and finance permissions are required.',403);
 return admin;
}
function errorResponse(e:unknown){return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Referral policy request failed.'},{status:e instanceof RequestAuthError?e.status:500});}
export async function GET(req:NextRequest){try{await requirePolicyAdmin(req);return NextResponse.json(await readReferralBonusPolicy(),{headers:{'Cache-Control':'no-store'}});}catch(e){return errorResponse(e);}}
export async function POST(req:NextRequest){try{
 const admin=await requirePolicyAdmin(req);
 const body=await req.json().catch(()=>null);
 if(!body||!isReferralBonusMode(body.mode)||!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0)
 return NextResponse.json({error:'Choose exactly one valid referral bonus mode.'},{status:400});
 const saved=await setReferralBonusPolicy(body.mode,body.expectedVersion,admin.uid);
 if(!saved)return NextResponse.json({error:'Policy changed. Reload before saving.'},{status:409});
 return NextResponse.json(saved);
}catch(e){return errorResponse(e);}}
