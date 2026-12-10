export function certificateVerificationUrl(origin:string,code:string){
 if(!/^[a-f0-9]{48}$/.test(code))throw Error('Invalid verification code');
 const base=new URL(origin);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Expected trusted HTTPS application origin');
 const url=new URL('/certificates/verify',base.origin);
 url.searchParams.set('code',code);
 return url.toString();
}
