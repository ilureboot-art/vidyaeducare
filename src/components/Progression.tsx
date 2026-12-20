'use client';
import {useAuth} from '@/firebase';
import {useState} from 'react';
import {streams} from '@/lib/season';
export function Progression({studentId,year,standard}:{studentId:string;year:string;standard:string}){
 const {user}=useAuth();
 const [stream,setStream]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 async function send(action:'request'|'confirm'){
  if(!user||busy)return;
  setBusy(true);
  try{
   const response=await fetch('/api/admin/schedules/progression',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
    body:JSON.stringify({action,students:[{studentId,year:Number(year?.slice(0,4)),stream}]})});
   if(!response.ok)throw Error();
   setStatus(action==='request'?'Request saved. Parent confirmation required.':'Confirmed. Awaiting academic verification.');
  }catch{setStatus('Unable to proceed. Check your year, stream and request status.');}finally{setBusy(false);}
 }
 return <details className="mt-3 text-sm"><summary>Academic progression · {year}</summary>
  <p>Platform classification only. School admission and subscription expiry stay unchanged.</p>
  {parseInt(standard)===10&&<label>HSC stream <select value={stream} onChange={e=>setStream(e.target.value)}>
   <option value="">Select stream</option>{streams.map(s=><option key={s}>{s}</option>)}</select></label>}
  <div className="flex gap-3"><button type="button" disabled={busy} onClick={()=>send('request')}>Request {parseInt(standard)===12?'completion':'promotion'}</button>
  <button type="button" disabled={busy} onClick={()=>send('confirm')}>Confirm as parent</button></div>
  <p role="status">{status}</p></details>;
}
