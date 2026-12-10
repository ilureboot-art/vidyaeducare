'use client';
import {useState} from 'react';
export default function CertificateVerificationPage(){
 const [code,setCode]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 async function verify(value:string){
 setBusy(true);setMessage('');
 try{
 const response=await fetch('/api/certificates/verify?code='+encodeURIComponent(value.trim()),{cache:'no-store'});
 const data=await response.json();
 setMessage(!response.ok&&response.status!==400?'Verification temporarily unavailable.':data.verified===true?'Verified certificate: '+String(data.type).replace(/_/g,' ')+' | Standard '+data.standard+' | Issued '+new Date(data.issuedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'Certificate could not be verified.');
 }catch{setMessage('Verification temporarily unavailable.');}finally{setBusy(false);}
 }
 return <main className="mx-auto max-w-xl space-y-4 p-6"><h1 className="text-2xl font-bold">Vidya Educare Certificate Verification</h1><p>Enter the secure verification code printed on the certificate.</p><form className="space-y-3" onSubmit={e=>{e.preventDefault();void verify(code);}}><label htmlFor="verification-code">Verification code</label><input id="verification-code" className="block w-full rounded border p-2" value={code} onChange={e=>setCode(e.target.value)} maxLength={48} required pattern="[a-f0-9]{48}" autoComplete="off"/><button className="rounded border px-4 py-2" disabled={busy} type="submit">{busy?'Verifying…':'Verify certificate'}</button></form><p role="status">{message}</p></main>;
}
