import 'server-only';
import {adminAuth,adminDb} from '@/firebase/admin-init';

// AI actions must check a verified server-side entitlement. A browser-side
// subscription badge or localStorage trial counter cannot authorize billing.
export async function requireAiEntitlement(token:unknown,tool:'doubt'|'notes',now=Date.now()){
 if(typeof token!=='string'||!token.trim())throw Error('AI authentication required');
 const identity=await adminAuth.verifyIdToken(token,true).catch(()=>null);
 if(!identity?.uid)throw Error('AI authentication failed');
 const [grant,config,students,codes]=await Promise.all([
  adminDb.collection('aiAccess').doc(identity.uid).get(),
  adminDb.collection('configs').doc('store').get(),
  adminDb.collection('students').where('parentId','==',identity.uid).limit(1).get(),
  adminDb.collection('activationCodes').doc(identity.uid).get(),
 ]);
 const data=grant.data();
 const flag=tool==='doubt'?'hasDoubtSolver':'hasNotesGenerator';
 const expiry=tool==='doubt'?'doubtSolverExpiresAt':'notesGeneratorExpiresAt';
 const until=data?.[expiry];
 const expiresAt=typeof until?.toMillis==='function'?until.toMillis():
   typeof until==='string'||typeof until==='number'||until instanceof Date?
     new Date(until).getTime():NaN;
 const paid=data?.[flag]===true||(Number.isFinite(expiresAt)&&expiresAt>now);
 const complimentary=config.data()?.grantFreeAiToolsWithMockArena===true&&
   (!students.empty||(Array.isArray(codes.data()?.codes)&&codes.data()!.codes.length>0));
 if(paid||complimentary)return {uid:identity.uid,access:paid?'PAID_OR_ACTIVATED':'ADMIN_FREE_GRANT'};
 // V44: limited, authenticated and non-financial unpaid AI trial.
 // Global switch stays OFF until explicitly accepted in production.
 if(process.env.ENABLE_V122_AI_UNPAID_TRIAL!=='1')throw Error('A valid AI subscription is required');
 const doc=adminDb.collection('aiTrialsV122').doc(identity.uid);
 const used=await adminDb.runTransaction(async tx=>{
  const previous=await tx.get(doc);
  const old=previous.data()??{};
  const field=tool==='doubt'?'doubtUses':'notesUses';
  const count=old[field]===undefined?0:old[field];
  if(!Number.isSafeInteger(count)||count<0||count>=5)
   throw Error('Free AI trial limit reached');
  tx.set(doc,{[field]:count+1,updatedAtMs:now},{merge:true});
  return count+1;
 });
 return {uid:identity.uid,access:'LIMITED_AUTHENTICATED_TRIAL',trialUses:used};

}
