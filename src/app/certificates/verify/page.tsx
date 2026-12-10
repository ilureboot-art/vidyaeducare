'use client';
import {useState,useEffect} from 'react';
export default function CertificateVerificationPage(){
 const [code,setCode]=useState('');
 const [requested,setRequested]=useState<{code:string}|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
 const value=new URLSearchParams(window.location.search).get('code');
 if(value!==null){setCode(value.slice(0,48));setRequested({code:value});}
 },[]);
 useEffect(()=>{
 if(!requested)return;
 const value=requested.code.trim();
 if(!/^[a-f0-9]{48}$/.test(value)){setMessage('Invalid verification code.');setBusy(false);return;}
 const controller=new AbortController();
 setBusy(true);setMessage('');
 void (async()=>{
 try{
 const response=await fetch('/api/certificates/verify?code='+encodeURIComponent(value),{cache:'no-store',signal:controller.signal,referrerPolicy:'no-referrer'});
 const data=await response.json();
 if(!controller.signal.aborted)setMessage(!response.ok&&response.status!==400?'Verification temporarily unavailable.':data.verified===true?'Verified certificate: '+String(data.type).replace(/_/g,' ')+' | Standard '+data.standard+' | Issued '+new Date(data.issuedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'Certificate could not be verified.');
 }catch{if(!controller.signal.aborted)setMessage('Verification temporarily unavailable.');}finally{if(!controller.signal.aborted)setBusy(false);}
 })();
 return ()=>controller.abort();
 },[requested]);
 return <main className="mx-auto max-w-xl space-y-4 p-6"><h1 className="text-2xl font-bold">Vidya Educare Certificate Verification</h1><p>Scan the certificate QR code or enter its verification code.</p><form className="space-y-3" onSubmit={e=>{e.preventDefault();setRequested({code});}}><label htmlFor="verification-code">Verification code</label><input id="verification-code" className="block w-full rounded border p-2" value={code} onChange={e=>{setCode(e.target.value);setRequested(null);setBusy(false);setMessage('');}} maxLength={48} required pattern="[a-f0-9]{48}" autoComplete="off"/><button className="rounded border px-4 py-2" disabled={busy} type="submit">{busy?'Verifying…':'Verify certificate'}</button></form><p role="status">{message}</p></main>;
}
