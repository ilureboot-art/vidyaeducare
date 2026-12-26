import {describe,it,expect,vi} from 'vitest';
import {authorizeExpiryScheduler,expiryAuthDiagnostics,V122_SCHEDULER_ACCOUNT as email,V122_SCHEDULER_AUDIENCE as audience} from './scheduler-auth-v122';
const token=(payload:object)=>'routing.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.unverified';
const verified={iss:'https://accounts.google.com',aud:audience,email,email_verified:true};
const header=(payload:object,mark=false)=>{const h=new Headers({authorization:'Bearer '+token(payload)});if(mark)h.set('x-cloudscheduler','true');return h;};
describe('V12.2 expiry scheduler strict identity routing',()=>{
 it('accepts only a verified exact Google scheduler token, even without an optional proxy header',async()=>{
  const verify=vi.fn().mockResolvedValue(verified),h=header(verified);
  await expect(authorizeExpiryScheduler(h,email,verify)).resolves.toBe(true);
  expect(verify).toHaveBeenCalledWith(token(verified),audience);
 });
 it('allows a verified identity with a scheduler header',async()=>{
  await expect(authorizeExpiryScheduler(header(verified,true),email,vi.fn().mockResolvedValue(verified))).resolves.toBe(true);
 });
 it('does not trust a spoofed scheduler header without authorization',async()=>{
  const verify=vi.fn();
  await expect(authorizeExpiryScheduler(new Headers({'x-cloudscheduler':'True'}),email,verify)).rejects.toMatchObject({status:401,reason:'missing_bearer'});
  expect(verify).not.toHaveBeenCalled();
 });
 it('fails closed if the configured identity is blank or any different service account',async()=>{
  for(const configured of [undefined,'other@vidyaeducare.iam.gserviceaccount.com'])
   await expect(authorizeExpiryScheduler(header(verified,true),configured,vi.fn())).rejects.toMatchObject({status:403,reason:'scheduler_config'});
 });
 it('never treats decoded hints as proof of signature, expiry or identity',async()=>{
  await expect(authorizeExpiryScheduler(header(verified),email,vi.fn().mockResolvedValue(null))).rejects.toMatchObject({status:403});
  await expect(authorizeExpiryScheduler(header(verified),email,vi.fn().mockRejectedValue(new Error('signature or expiry invalid')))).rejects.toMatchObject({status:403});
 });
 it.each([{email:'other@vidyaeducare.iam.gserviceaccount.com'},{email_verified:false},{email_verified:'true'},{aud:'https://wrong.example'},{iss:'https://wrong.example'}])('denies mismatching verified claims %j',async(overrides)=>{
  await expect(authorizeExpiryScheduler(header(verified,true),email,vi.fn().mockResolvedValue({...verified,...overrides}))).rejects.toMatchObject({status:403,reason:'invalid_oidc'});
 });
 it('never authorizes an ordinary Firebase token; existing admin verification remains required',async()=>{
  const verify=vi.fn(),h=header({iss:'https://securetoken.google.com/vidyaeducare',aud:'vidyaeducare',email:'admin@example.test'});
  await expect(authorizeExpiryScheduler(h,email,verify)).resolves.toBe(false);
  await expect(authorizeExpiryScheduler(new Headers(),email,verify)).resolves.toBe(false);
  expect(verify).not.toHaveBeenCalled();
 });
 it('does not leak token material in sanitized diagnostics',()=>{
  const d=expiryAuthDiagnostics(header(verified),email);
  expect(d).toEqual({schedulerHeader:false,bearerPresent:true,googleTokenHint:true,schedulerConfigured:true});
  expect(JSON.stringify(d)).not.toContain(token(verified));
 });
});
