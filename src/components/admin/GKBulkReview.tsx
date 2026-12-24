'use client';
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {validateGKBundle,type GKBundle} from '@/lib/gk-bulk-review';
export function GKBulkReview(){
 const {user}=useAuth();
 const [bundle,setBundle]=useState<GKBundle|null>(null);
 const [digest,setDigest]=useState('');
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [approved,setApproved]=useState(false);
 async function read(file?:File){
  setBundle(null);setDigest('');setError('');setStatus('');setConfirmed(false);setApproved(false);
  if(!file)return;
  try{
   if(file.size>10_000_000)throw Error('Review file exceeds 10 MB');
   const bytes=await file.arrayBuffer();
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
   setBundle(validateGKBundle(JSON.parse(new TextDecoder().decode(bytes))));setDigest(sha);
  }catch(e){setError(e instanceof Error?e.message:'Invalid file');}
 }
 async function run(publish:boolean){
  if(!user||!bundle||!confirmed||busy||publish&&!approved)return;
  if(!window.confirm(publish?'Freeze and publish all validated future events?':'Approve each reviewed question using the normal audited approval API?'))return;
  setBusy(true);setError('');setStatus('');
  try{
   validateGKBundle(bundle);
   let done=0;
   const requests=publish?bundle.events.map(e=>({action:'publish',...e})):
      bundle.questions.map(question=>({action:'approveQuestion',question,verifiedBilingual:true,verifiedAgeAppropriate:true}));
   // Each row uses the existing audited admin transaction and duplicate guard.
   // Events remain sequential so conflicts are re-read between publications.
   const size=publish?1:6;
   for(let i=0;i<requests.length;i+=size){
    const outcomes=await Promise.allSettled(requests.slice(i,i+size).map(async body=>{
      const result=await fetch('/api/admin/schedules/gk',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data=await result.json();
      if(!result.ok||typeof data.revision!=='string')throw Error('Rejected: '+('question' in body?body.question.id:body.id));
    }));
    done+=outcomes.filter(r=>r.status==='fulfilled').length;
    setStatus((publish?'Published ':'Approved ')+done+'/'+requests.length);
    const failures=outcomes.filter(r=>r.status==='rejected') as PromiseRejectedResult[];
    if(failures.length)throw Error(failures.map(r=>String(r.reason)).join('; ')+'; stop. Same file may be retried safely after resolving the conflict.');
   }
   if(!publish)setApproved(true);
  }catch(e){setError(e instanceof Error?e.message:'Request failed');}
  finally{setBusy(false);}
 }
 return <details className="rounded border p-4 space-y-3">
  <summary>Bulk reviewed GK bundle publication</summary>
  <p>Upload only a private, question-by-question reviewed bilingual JSON bundle. No data is sent until approval.</p>
  <label>Reviewed GK bundle JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>void read(e.target.files?.[0])}/></label>
  {bundle&&<div><p>Validated {bundle.questions.length} question pairs; {bundle.events.length} future events. SHA-256: <code>{digest}</code></p>
   <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> I confirm question-by-question review and authorize the audited batch.</label>
   <div><button type="button" disabled={!user||!confirmed||busy} onClick={()=>void run(false)}>Approve reviewed GK questions</button>
   <button type="button" disabled={!user||!confirmed||busy||!approved} onClick={()=>void run(true)}>Publish reviewed GK events</button></div></div>}
  <p role="status">{status}</p>{error&&<p role="alert">{error}</p>}
 </details>;
}
