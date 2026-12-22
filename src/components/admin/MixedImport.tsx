"use client";
import {useState} from 'react';
import Papa from 'papaparse';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export function MixedImport(){
  const {user}=useAuth();
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  return <details className="my-3">
    <summary>Approve independent QuizClash questions</summary>
    <form className="grid gap-2 p-2" onSubmit={async e=>{
      e.preventDefault();
      if(busy||!user)return;
      const form=e.currentTarget;
      const fields=new FormData(form);
      const file=fields.get('csv');
      setBusy(true);
      try{
        if(!(file instanceof File)||file.size>1000000) throw Error('Choose a CSV of up to 1 MB');
        const parsed=Papa.parse<Record<string,string>>(await file.text(),{header:true,skipEmptyLines:'greedy'});
        if(parsed.errors.length) throw Error(parsed.errors[0].message);
        fields.delete('csv');
        const response=await fetch('/api/admin/question-bank/mixed',{method:'POST',
          headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
          body:JSON.stringify({...Object.fromEntries(fields),columns:parsed.meta.fields,rows:parsed.data,
            verified:true,equivalent:true,independent:true})});
        const result=await response.json();
        if(!response.ok) throw Error(result.error);
        setNotice(result.approved+' questions approved under revision '+result.revision);
        form.reset();
      }catch(e){setNotice(e instanceof Error?e.message:'Unable to approve questions');}
      finally{setBusy(false);}
    }}>
      <p>Upload 1–50 bilingual pairs for one covered concept using the existing 12-column template.</p>
      {Object.entries({sourceId:'Completed mock ID',part:'Book part',chapter:'Chapter number',concept:'Covered concept',textbook:'Textbook reference'}).map(([name,label])=>
        <label key={name}>{label}<Input required name={name}/></label>)}
      <Input type="file" accept=".csv" required name="csv"/>
      <label><input type="checkbox" required/> I verified the answers, bilingual equivalence and independence from prior questions, including paraphrases.</label>
      <Button disabled={busy}>Approve and import</Button>
      <p role="status">{notice}</p>
    </form>
  </details>;
}
