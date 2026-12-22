import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {SponsorError} from '@/lib/sponsorship-management';
import {sponsorAdminList,sponsorAdminAction} from '@/lib/sponsorship-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const reply=(x:unknown,status=200)=>NextResponse.json(x,{headers,status});
function error(e:unknown){return reply({error:e instanceof SponsorError||e instanceof RequestAuthError?e.message:'Sponsorship management unavailable.'},e instanceof SponsorError||e instanceof RequestAuthError?e.status:503);}
export async function GET(req:NextRequest){
 try{const actor=await verifyRequester(req,true);return reply({...await sponsorAdminList(req.nextUrl.searchParams.get('cursor')),canConfigure:actor.permissions.includes('configuration')});}catch(e){return error(e);}
}
export async function POST(req:NextRequest){
 try{const actor=await verifyRequester(req,true);return reply(await sponsorAdminAction(actor.uid,await req.json(),actor.permissions.includes('configuration')));}catch(e){return error(e);}
}
