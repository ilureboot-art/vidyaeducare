import {it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
const enabled=process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:9082'&&
 process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&
 process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='demo-vidya-quiz';
async function register(prefix:string){
 const email=prefix+'-'+crypto.randomUUID()+'@demo.invalid';
 const password=crypto.randomUUID()+'Aa9!';
 const r=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email,password,returnSecureToken:true})
 });
 expect(r.status).toBe(200);
 return r.json() as Promise<{idToken:string;localId:string}>;
}
it.skipIf(!enabled)('authenticated unpaid AI trial quota and paid entitlements are enforced server-side',async()=>{
 const {adminDb}=await import('@/firebase/admin-init');
 const {requireAiEntitlement}=await import('@/lib/ai-server-entitlement');
 const first=await register('ai-trial'),second=await register('ai-paid'),third=await register('ai-denied');
 await adminDb.collection('configs').doc('store').set({grantFreeAiToolsWithMockArena:false});
 vi.stubEnv('ENABLE_V122_AI_UNPAID_TRIAL','0');
 try{
  await expect(requireAiEntitlement(undefined,'doubt')).rejects.toThrow('authentication');
  await expect(requireAiEntitlement(first.idToken,'doubt')).rejects.toThrow('subscription');
  vi.stubEnv('ENABLE_V122_AI_UNPAID_TRIAL','1');
  await Promise.all(Array.from({length:5},()=>requireAiEntitlement(first.idToken,'doubt')));
  await expect(requireAiEntitlement(first.idToken,'doubt')).rejects.toThrow('trial limit');
  const count=(await adminDb.collection('aiTrialsV122').doc(first.localId).get()).get('doubtUses');
  expect(count).toBe(5);
  expect((await requireAiEntitlement(first.idToken,'notes')).access).toBe('LIMITED_AUTHENTICATED_TRIAL');
  expect((await adminDb.collection('aiTrialsV122').doc(first.localId).get()).get('notesUses')).toBe(1);
  await adminDb.collection('aiAccess').doc(second.localId).set({
   hasDoubtSolver:true,hasNotesGenerator:true,
  });
  const paid=await requireAiEntitlement(second.idToken,'doubt');
  expect(paid.access).toBe('PAID_OR_ACTIVATED');
  expect((await adminDb.collection('aiTrialsV122').doc(second.localId).get()).exists).toBe(false);
  expect((await requireAiEntitlement(third.idToken,'doubt')).access).toBe('LIMITED_AUTHENTICATED_TRIAL');
  vi.stubEnv('ENABLE_V122_AI_UNPAID_TRIAL','0');
  await expect(requireAiEntitlement(third.idToken,'notes')).rejects.toThrow('subscription');
  expect((await requireAiEntitlement(second.idToken,'notes')).access).toBe('PAID_OR_ACTIVATED');
 }finally{vi.unstubAllEnvs();}
},90000);
