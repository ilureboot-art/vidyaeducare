"use client";
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export function ChampionshipDraft(){
  const {user}=useAuth();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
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
        setNotice(response.ok?'Draft revision '+data.revision:data.error);
      }catch{setNotice('Unable to confirm draft. Check audit history before retrying.');}
      finally{setBusy(false);}
    }}>
      {Object.entries({year:'Starting year',standard:'Standard (4–10)',minParticipation:'Minimum attempts',
        qualifyingPercent:'Minimum score (%)',mockWeight:'Mock weight (%)',quizWeight:'QuizClash weight (%)',
        top:'Top ranks',amountPaise:'Proposed amount in paise (0 for non-cash)'}).map(([name,label])=>
        <label key={name}>{label}<Input required type="number" min={0} step={name.includes('Weight')||name==='qualifyingPercent'?0.01:1} name={name}/></label>)}
      <label>Eligibility criteria<Input name="eligibility" required maxLength={500}/></label>
      {Object.entries({method:['Ranking method','weighted_mean'],tie:['Tie rule','shared','participation'],
        champion:['Champion selection','all_first','single_first'],rewardType:['Reward proposal','none','certificate','cash']})
        .map(([key,[title,...options]])=><label key={key}>{title}
          <select className="block w-full border p-2" name={key} required defaultValue="">
            <option value="">Select</option>
            {options.map(o=><option value={o} key={o}>{o.replace(/_/g,' ')}</option>)}
          </select></label>)}
      <Button disabled={busy||!user}>Save draft revision</Button>
      <p role="status">{notice}</p>
    </form>
  </details>;
}
