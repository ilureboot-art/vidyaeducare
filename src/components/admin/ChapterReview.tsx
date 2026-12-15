"use client";
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import type {TestSet} from '@/lib/question-bank';
const empty=()=>({part:'',number:'',en:'',mr:'',concepts:['']});
const labels={part:'Textbook part',number:'Official chapter number',en:'English title',mr:'Marathi title',concepts:'Concepts, separated by commas'};
export function ChapterReview({set,refresh}:{set:TestSet;refresh:()=>void}){
  const {user}=useAuth();
  const [open,setOpen]=useState(false);
  const [medium,setMedium]=useState('');
  const [category,setCategory]=useState('');
  const [number,setNumber]=useState('');
  const [rows,setRows]=useState([empty()]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <Dialog open={open} onOpenChange={next=>{
    if(next){setMedium(set.medium??'');setCategory(set.accessCategory??'');setRows(set.chapters?.length?set.chapters:[empty()]);setNumber(set.setNumber??'');setError('');}
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">Review chapters</Button></DialogTrigger>
    <DialogContent className="max-h-[85vh] overflow-y-auto">
      <DialogTitle>{set.standard} · {set.subject} · {set.name}</DialogTitle>
      <form className="space-y-4" onSubmit={async event=>{
        event.preventDefault();
        if(!user||busy) return;
        setBusy(true);
        try{
          const response=await fetch('/api/admin/question-bank/chapters',{method:'POST',
            headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
            body:JSON.stringify({original:set,medium,category,setNumber:number,chapters:rows,confirmed:true})});
          if(!response.ok) throw Error((await response.json()).error);
          setOpen(false);refresh();
        }catch(e){setError(e instanceof Error?e.message:'Unable to save review');}
        finally{setBusy(false);}
      }}>
        <label>Test set number<input className="block w-full border p-2" required value={number} onChange={e=>setNumber(e.target.value)}/></label>
        <label className="block">Approved medium
          <select required value={medium} onChange={e=>setMedium(e.target.value)} className="block w-full border p-2">
            <option value="">Select medium</option><option>Marathi</option><option>English</option><option>Semi-English</option>
          </select>
        </label>
        <label className="block">Planned access category
          <select className="block w-full border p-2" required value={category} onChange={e=>setCategory(e.target.value)}>
            <option value="">Choose category</option><option>FREE</option><option>PAID</option>
          </select>
        </label>
        <p>Existing subscriptions and live access stay unchanged.</p>
        {rows.map((row,i)=><fieldset key={i} className="space-y-2 rounded border p-3">
          <legend>Chapter {i+1}</legend>
          {(Object.keys(labels) as Array<keyof typeof labels>).map(key=><label key={key} className="block">
            {labels[key]}<input required className="block w-full border p-2" value={key==='concepts'?row.concepts.join(','):row[key]}
              onChange={e=>setRows(rows.map((item,j)=>i!==j?item:{...item,[key]:key==='concepts'?e.target.value.split(','):e.target.value}))}/>
          </label>)}
          {rows.length>1&&<Button type="button" variant="outline" onClick={()=>setRows(rows.filter((_,j)=>i!==j))}>Remove chapter</Button>}
        </fieldset>)}
        <Button type="button" variant="outline" disabled={rows.length>=25} onClick={()=>setRows([...rows,empty()])}>Add chapter</Button>
        <label className="block"><input type="checkbox" required/> I verified all 25 bilingual questions, answer keys and official chapter references.</label>
        {error&&<p role="alert">{error}</p>}
        <Button disabled={busy||!user}>Approve set and record revision</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
