'use client';
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
type Receipt={rows:{id:string;status:string;name:string;collisions:string[]}[];digest:string;dryRun:boolean;created:number};
export function ReviewedBankImport({refresh}:{refresh:()=>void}){
 const {user}=useAuth();
 const [banks,setBanks]=useState<unknown[]|null>(null);
 const [result,setResult]=useState<Receipt|null>(null);
 const [error,setError]=useState('');
 const [reviewed,setReviewed]=useState(false);
 const [busy,setBusy]=useState(false);
 async function run(commit:boolean){
  if(!user||!banks||busy||commit&&(!reviewed||!result?.dryRun))return;
  setBusy(true);setError('');
  try{
    const response=await fetch('/api/admin/question-bank/batch',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({banks,...(commit?{confirm:result!.digest,reviewed:true}:{})})});
    const json=await response.json();if(!response.ok)throw Error(json.error);
    setResult(json);if(commit){setReviewed(false);refresh();}
  }catch(e){setError(e instanceof Error?e.message:'Unable to validate reviewed manifest');}
  finally{setBusy(false);}
 }
 return <details className="rounded border p-3">
   <summary>Safely import reviewed academic banks (4th/5th paid)</summary>
   <p>Choose a private reviewed JSON manifest with up to 40 test sets. Preview checks every current question bank. Holds are never imported. This action does not schedule or publish tests or change existing records.</p>
   <label>Reviewed academic manifest<input type="file" accept=".json,application/json" className="block" disabled={busy} onChange={async e=>{
    setBanks(null);setResult(null);setReviewed(false);setError('');
    try{const file=e.target.files?.[0];if(!file)return;if(file.size>4_000_000)throw Error('Manifest exceeds 4 MB');const v=JSON.parse(await file.text());if(!Array.isArray(v)||!v.length||v.length>40)throw Error('Expected an array of 1–40 reviewed sets');setBanks(v);}
    catch(e){setError(e instanceof Error?e.message:'Invalid manifest');}
   }}/></label>
   <Button disabled={busy||!banks||!user} onClick={()=>run(false)}>Preview exact live duplicates</Button>
   {result&&<><p>{result.dryRun?'Preview only':'Completed'}: {result.rows.filter(r=>r.status==='CREATE').length} eligible, {result.rows.filter(r=>r.status==='HOLD').length} held, {result.rows.filter(r=>r.status==='EXISTS').length} already imported. Created: {result.created}.</p>
    <ul className="max-h-64 overflow-y-auto">{result.rows.map(r=><li key={r.id}>{r.name}: {r.status}{r.collisions.length?' — conflicts with '+r.collisions.join(', '):''}</li>)}</ul>
    {result.dryRun&&<><label className="block"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)} disabled={busy}/> I verified each question, aligned answers and official chapter references in the exact manifest and approve only the eligible reviewed sets.</label>
    <Button disabled={busy||!user||!reviewed||!result.rows.some(r=>r.status==='CREATE')} onClick={()=>run(true)}>Import eligible sets with academic revisions</Button></>}
   </>}
   {error&&<p role="alert">{error}</p>}
 </details>;
}
