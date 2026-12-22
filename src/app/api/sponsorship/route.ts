import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {SponsorError} from '@/lib/sponsorship-management';
import {sponsorPublic,sponsorOwn,sponsorAction} from '@/lib/sponsorship-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const reply=(x:unknown,status=200)=>NextResponse.json(x,{headers,status});
function error(e:unknown){return reply({error:e instanceof SponsorError||e instanceof RequestAuthError?e.message:'Sponsorship service unavailable.'},e instanceof SponsorError||e instanceof RequestAuthError?e.status:503);}
export async function GET(req:NextRequest){
 try{
  if(!req.headers.has('authorization'))return reply(await sponsorPublic());
  const {uid}=await verifyRequester(req);return reply(await sponsorOwn(uid));
 }catch(e){return error(e);}
}
export async function POST(req:NextRequest){
 try{const {uid}=await verifyRequester(req);return reply(await sponsorAction(uid,await req.json()));}catch(e){return error(e);}
}
