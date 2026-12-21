"use client";
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export function ChampionshipDraft(){
  const {user}=useAuth();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [key,setKey]=useState({year:'',standard:'',revision:''});
  const [studentId,setStudentId]=useState('');
  const [review,setReview]=useState<{digest?:string;config?:unknown;report?:unknown}>();
  async function act(action:string){
    if(!user||busy) return;
    if(action!=='inspect'&&action!=='calculate'&&!window.confirm('Confirm '+action+' for '+key.year+' / '+key.standard+' revision '+key.revision+' '+(action==='allocate'?studentId:'')+'?')) return;
    setBusy(true);
    try{
      const response=await fetch('/api/admin/schedules/championship/review',{method:'POST',
        headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
        body:JSON.stringify({year:Number(key.year),standard:Number(key.standard),revision:key.revision,
          action,digest:review?.digest||undefined,studentId:action==='allocate'?studentId:undefined})});
      const result=await response.json();
      if(!response.ok) throw Error(result.error);
      if(action==='inspect'||action==='calculate') setReview(result);
      else setReview(undefined);
      setNotice(result.completed?'Recorded '+result.completed+'. Reload the revision to continue.':'Review the evidence below.');
    }catch(e){setNotice(e instanceof Error?e.message:'Unable to verify action');}
    finally{setBusy(false);}
  }
  return <details className="rounded border p-3">
    <summary>Annual championship proposal</summary>
    <p className="my-3 text-sm">Save a draft for one academic year and standard. This does not publish results or authorize payments.</p>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async event=>{
      event.preventDefault();
      if(!user||busy) return;
      const form=new FormData(event.currentTarget);
      const payload:Record<string,string|number>={};
      for(const [key,value] of form.entries()){
        payload[key]=['tie','method','champion','rewardType','eligibility'].includes(key)?String(value):Number(value);
      }
      setBusy(true);setNotice('');
      try{
        const response=await fetch('/api/admin/schedules/championship',{method:'POST',
          headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
          body:JSON.stringify(payload)});
        const data=await response.json();
        if(response.ok){setKey({year:String(payload.year),standard:String(payload.standard),revision:data.revision});setReview(undefined);}
        setNotice(response.ok?'Draft revision '+data.revision:data.error);
      }catch{setNotice('Unable to confirm draft. Check audit history before retrying.');}
      finally{setBusy(false);}
    }}>
      {Object.entries({year:'Starting year',standard:'Standard (4–12)',minParticipation:'Minimum attempts',
        qualifyingPercent:'Minimum score (%)',mockWeight:'Mock weight (%)',quizWeight:'QuizClash weight (%)',
        top:'Top ranks',amountPaise:'Proposed amount in paise (0 for non-cash)'}).map(([name,label])=>
        <label key={name}>{label}<Input required type="number" min={0} step={name.includes('Weight')||name==='qualifyingPercent'?0.01:1} name={name}/></label>)}
      <label>Eligibility criteria<Input name="eligibility" required maxLength={500}/></label>
      {Object.entries({method:['Ranking method','weighted_mean','equal_subject_mean'],tie:['Tie rule','shared','participation'],
        champion:['Champion selection','all_first','single_first'],rewardType:['Reward proposal','none','certificate','cash']})
        .map(([key,[title,...options]])=><label key={key}>{title}
          <select className="block w-full border p-2" name={key} required defaultValue="">
            <option value="">Select</option>
            {options.map(o=><option value={o} key={o}>{o.replace(/_/g,' ')}</option>)}
          </select></label>)}
      <Button disabled={busy||!user}>Save draft revision</Button>
      <p role="status">{notice}</p>
    </form>
    <section className="space-y-3 border-t pt-4">
      <h3>Review and publication</h3>
      {(['year','standard','revision'] as const).map(field=><label key={field}>{field}
        <Input value={key[field]} disabled={busy} onChange={e=>{setKey({...key,[field]:e.target.value});setReview(undefined);}}/></label>)}
      <Button disabled={busy} onClick={()=>act('inspect')}>Load revision</Button>
      {review&&<>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(review,null,2)}</pre>
        <div className="flex flex-wrap gap-2">
          {Object.entries({approveRules:'Approve eligibility and formula',calculate:'Calculate standings',
            approveResults:'Approve results',publish:'Publish results',approveReward:'Approve proposed rewards'})
            .map(([action,label])=><Button variant="outline" key={action} disabled={busy} onClick={()=>act(action)}>{label}</Button>)}
        </div>
        <label>Eligible topper ID<Input value={studentId} onChange={e=>setStudentId(e.target.value)}/></label>
        <Button disabled={!studentId||busy} onClick={()=>act('allocate')}>Allocate approved reward</Button>
      </>}
    </section>
  </details>;
}
