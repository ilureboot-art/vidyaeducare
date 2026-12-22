import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {premiumFlags,validPremiumFlags} from '@/lib/premium-learning';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{headers,status});
export async function GET(req:NextRequest){
  try{
    await verifyRequester(req,true);
    const d=await adminDb.collection('configs').doc('premiumLearning').get();
    return reply({features:premiumFlags(d.exists?d.data()?.features??null:undefined)});
  }catch(e){return reply({error:'Access or configuration unavailable.'},e instanceof RequestAuthError?e.status:503);}
}
export async function POST(req:NextRequest){
  try{
    const {uid}=await verifyRequester(req,true);
    const body=await req.json();
    if(!validPremiumFlags(body?.features))return reply({error:'All seven boolean feature settings are required.'},400);
    await adminDb.collection('configs').doc('premiumLearning').set({features:body.features,updatedBy:uid,updatedAt:new Date().toISOString()});
    return reply({features:body.features});
  }catch(e){return reply({error:'Configuration update failed.'},e instanceof RequestAuthError?e.status:503);}
}
