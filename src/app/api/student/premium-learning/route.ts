import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {getPremiumLearning} from '@/lib/premium-learning-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:NextRequest){
  try{
    const {uid}=await verifyRequester(req);
    return NextResponse.json(await getPremiumLearning(uid,req.nextUrl.searchParams.get('studentId')??''),{headers});
  }catch(e){
    return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Premium learning is temporarily unavailable.'},{headers,status:e instanceof RequestAuthError?e.status:503});
  }
}
