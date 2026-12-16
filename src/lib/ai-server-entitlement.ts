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
 if(!paid&&!complimentary)throw Error('A valid AI subscription is required');
 return {uid:identity.uid,access:paid?'PAID_OR_ACTIVATED':'ADMIN_FREE_GRANT'};
}
