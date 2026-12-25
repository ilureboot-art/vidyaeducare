'use client';
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {GKBulkReview} from './GKBulkReview';
import {summer,gkCompetitionLabel,gkAccessLabel,gkRequiresAcademicSubscription} from '@/lib/season';

export function SeasonalControls(){
 const {user}=useAuth();
 const [year,setYear]=useState(new Date().getFullYear());
 const [selectedSlotId,setSelectedSlotId]=useState('');
 const slots=summer(year);
 const selectedSlot=slots.find(s=>s.id===selectedSlotId)??slots[0];
 const subscriptionRequired=gkRequiresAcademicSubscription(selectedSlot);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 async function submit(form:HTMLFormElement,mode:'gk'|'progression'){
  if(!user||busy)return;
  const values=new FormData(form);
  const action=String(values.get('action'));
  setBusy(true);
  try{
   const body=mode==='progression'?{action,students:String(values.get('rows')).trim().split(/\r?\n/).map(row=>{
    const [studentId,stream,evidence,curriculum]=row.split(',').map(s=>s.trim());
    return {studentId,year,stream:stream||'',evidence:evidence||undefined,curriculum:curriculum||undefined};
   })}:action==='approveQuestion'?{action,question:JSON.parse(String(values.get('question'))),verifiedBilingual:true,verifiedAgeAppropriate:true}:
    {action,year,id:values.get('slot'),competitionMode:selectedSlot.competitionMode,accessCategory:values.get('access'),ids:String(values.get('ids')).trim().split(/[,\s]+/)};
   if(action!=='monitor'&&!window.confirm('Confirm '+action+' after reviewing all supporting evidence?'))return;
   const res=await fetch('/api/admin/schedules/'+mode,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
   const data=await res.json();
   if(!res.ok)throw Error(data.error);
   setMessage(mode==='progression'?data.map((r:{studentId:string;status:string;expiresAt?:string;expired?:boolean})=>
    [r.studentId,r.expired?'Expired':r.status,r.expiresAt].join(' ')).join('\n'):'Saved revision '+data.revision);
   form.reset();
  }catch(e){setMessage(e instanceof SyntaxError?'Invalid question JSON.':e instanceof Error?e.message:'Request failed');}
  finally{setBusy(false);}
 }
 async function verifyPinned(){
  if(!user||busy)return;
  setBusy(true);
  try{
   const res=await fetch('/api/admin/schedules/gk',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({action:'verifyScopedPublished'}),cache:'no-store'});
   const result=await res.json();
   if(!res.ok)throw Error(result.error||'Verification unavailable');
   const failed=Array.isArray(result.failed)?result.failed.join(', '):'';
   setMessage('Read-only Summer GK frozen snapshot verification: '+result.passed+'/'+result.expected+' '+result.status+(failed?' | Failed: '+failed:''));
  }catch(e){setMessage(e instanceof Error?e.message:'Verification unavailable');}
  finally{setBusy(false);}
 }
 return <details className="rounded border p-4 space-y-4">
  <summary>Summer GK and student progression</summary>
  <button type="button" disabled={busy} className="border rounded p-2" onClick={()=>void verifyPinned()}>Verify 32 published Summer GK snapshots (read only)</button>
  <label>Calendar year for GK or starting year of completed grade
   <select className="border p-2" value={year} onChange={e=>{setYear(Number(e.target.value));setSelectedSlotId('');}}>
    {Array.from({length:100},(_,i)=>2000+i).map(y=><option key={y}>{y}</option>)}
   </select>
  </label>
  <form className="grid gap-2" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,'gk');}}>
   <input type="hidden" name="action" value="approveQuestion"/>
   <label>Private bilingual question JSON with id, standard, text, options, correctAnswer, source, category, difficulty and semanticId</label>
   <textarea required name="question" autoComplete="off" className="border p-2"/>
   <label><input type="checkbox" required/> I verified both languages, the answer, age suitability and semantic uniqueness.</label>
   <button disabled={busy}>Approve GK question</button>
  </form>
  <form className="grid gap-2" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,'gk');}}>
   <input type="hidden" name="action" value="publish"/>
   <select name="slot" className="border p-2" value={selectedSlot.id} onChange={e=>setSelectedSlotId(e.target.value)}>{slots.map(s=><option key={s.id} value={s.id}>{s.standard} · {s.id.slice(3,13)} · {gkCompetitionLabel(s.competitionMode)}{s.competitionMode==='GK_WEEKLY_LEGACY'?' (standby / legacy weekly slot)':''} · 11 AM–noon IST</option>)}</select>
   <select key={selectedSlot.id} name="access" defaultValue={subscriptionRequired?'PAID':'FREE'}><option value="FREE" disabled={subscriptionRequired}>FREE</option><option value="PAID">{gkAccessLabel('PAID')}</option></select>
   <textarea required name="ids" className="border p-2" placeholder="25 approved GK question IDs"/>
   <button disabled={busy}>Freeze and publish competition</button>
  </form>
  <form className="grid gap-2" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,'progression');}}>
   <select name="action"><option value="monitor">Check subscription validity</option><option value="verify">Verify progression after parent confirmation</option><option value="correct">Reverse mistaken progression using a new evidence ID</option></select>
   <label>Up to 25 students, one per line. For promotion include stream after grade 10, evidence ID and approved curriculum ID. Leave unused columns blank.</label>
   <textarea required name="rows" className="border p-2" placeholder="Student ID,stream,evidence ID,curriculum ID"/>
   <button disabled={busy}>Submit selected operation</button>
  </form>
  <GKBulkReview/>
  <pre role="status" className="whitespace-pre-wrap">{message}</pre>
 </details>;
}
