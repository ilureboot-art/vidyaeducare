/** Strict scheduler OIDC authentication. Unverified JWT claims are used only to choose
 * the verifier, never to authorize a request. The Google verifier must authenticate
 * the signature, expiry and exact audience before this identity check can succeed. */
export const V122_SCHEDULER_ACCOUNT='quizclash-scheduler@vidyaeducare.iam.gserviceaccount.com';
export const V122_SCHEDULER_AUDIENCE='https://studio--vidyaeducare.us-central1.hosted.app/api/admin/schedules/expiry';
const GOOGLE_ISSUERS=new Set(['accounts.google.com','https://accounts.google.com']);
type Claims={iss?:unknown;aud?:unknown;email?:unknown;email_verified?:unknown};
export type VerifySchedulerToken=(token:string,audience:string)=>Promise<Claims|null|undefined>;
export class SchedulerAuthError extends Error{
 constructor(public readonly status:401|403,public readonly reason:'missing_bearer'|'scheduler_config'|'invalid_oidc'){
  super('Scheduler authentication denied');
 }
}
function bearer(headers:Headers){
 const value=headers.get('authorization')?.trim();
 return value?.match(/^Bearer ([^\s]+)$/i)?.[1];
}
function isGoogleHint(token:string|undefined){
 if(!token||token.length>16384)return false;
 try{
  const segments=token.split('.');
  if(segments.length!==3)return false;
  const p=JSON.parse(Buffer.from(segments[1],'base64url').toString('utf8')) as Claims;
  return GOOGLE_ISSUERS.has(String(p?.iss))||p?.email===V122_SCHEDULER_ACCOUNT;
 }catch{return false;}
}
export function expiryAuthDiagnostics(headers:Headers,configured:string|undefined){
 const token=bearer(headers);
 return {schedulerHeader:headers.get('x-cloudscheduler')?.trim().toLowerCase()==='true',
  bearerPresent:Boolean(token),googleTokenHint:isGoogleHint(token),schedulerConfigured:configured===V122_SCHEDULER_ACCOUNT};
}
/** Returns false only for ordinary non-scheduler requests; caller still runs the
 * existing Firebase administrator verifier. A scheduler-looking request fails
 * closed and never falls back to administrator access. Header absence alone
 * cannot deny a cryptographically verified dedicated scheduler identity. */
export async function authorizeExpiryScheduler(headers:Headers,configured:string|undefined,verify:VerifySchedulerToken):Promise<boolean>{
 const token=bearer(headers);
 const diagnostic=expiryAuthDiagnostics(headers,configured);
 if(!diagnostic.schedulerHeader&&!diagnostic.googleTokenHint)return false;
 if(configured!==V122_SCHEDULER_ACCOUNT)throw new SchedulerAuthError(403,'scheduler_config');
 if(!token)throw new SchedulerAuthError(401,'missing_bearer');
 const p=await verify(token,V122_SCHEDULER_AUDIENCE).catch(()=>null);
 if(!p||!GOOGLE_ISSUERS.has(String(p.iss))||p.aud!==V122_SCHEDULER_AUDIENCE||p.email!==configured||p.email_verified!==true)
  throw new SchedulerAuthError(403,'invalid_oidc');
 return true;
}
