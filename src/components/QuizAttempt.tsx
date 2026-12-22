"use client";
import {useState,useEffect,useRef} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import type {QuizState} from '@/lib/quizclash-assessment-v12';
import type {Question} from '@/lib/question-bank';

type Data={state:QuizState;serverTime?:number;questions?:Pick<Question,'id'|'text'|'options'>[];result?:{score:number}};
export function QuizAttempt({eventId,studentId,start,end,gk}:{gk?:boolean;eventId:string;studentId:string;start:number;end:number}){
  const {user}=useAuth();
  const [data,setData]=useState<Data>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [now,setNow]=useState(Date.now);
  const [offset,setOffset]=useState(0);
  const [index,setIndex]=useState(0);
  const pending=useRef(false);
  const retryAt=useRef(0);
  async function send(action:string,answer?:number){
    if(pending.current||!user) return;
    pending.current=true;setBusy(true);setError('');
    try{
      const res=await fetch('/api/student/quizclash-v12/attempt',{method:'POST',
        headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
        body:JSON.stringify({kind:gk?"gk":"quiz",action,eventId,studentId,revision:data?.state.revision,id:data?.questions?.[index]?.id,index:answer})});
      const body=await res.json();
      if(!res.ok) throw Error(body.error);
      setData(body);
      if(body.serverTime){setOffset(body.serverTime-Date.now());setNow(body.serverTime);}
    }catch(e){setError(e instanceof Error?e.message:'Please reconnect and refresh your attempt.');}
    finally{pending.current=false;setBusy(false);}
  }
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()+offset),1000);
    return ()=>clearInterval(timer);
  },[offset]);
  useEffect(()=>{
    if(data?.state.status==='ACTIVE'&&now>=data.state.deadline&&now>=retryAt.current&&!busy){
      retryAt.current=now+5000;
      void send('status');
    }
  },[now,busy,data]);
  const q=data?.questions?.[index];
  const remaining=Math.max(0,Math.ceil(((data?.state.deadline??0)-now)/1000));
  if(data?.result) return <p role="status">Final score {data.result.score} / 25</p>;
  return <div className="my-4 space-y-3">
    {!data&&<><p>20 minutes · Last full entry {new Date(end-1200000).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>
      <Button disabled={busy||now<start||now>=end} onClick={()=>send('start')}>{now>end-1200000?'Resume attempt':'Start or resume'}</Button></>}
    {data&&q&&<>
      <p>{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')} remaining · {index+1} of 25 · {Object.keys(data.state.answers).length} saved</p>
      <p>{q.text.en}</p><p lang="mr">{q.text.mr}</p>
      {q.options.en.map((label,i)=><button key={i} type="button" disabled={busy||!remaining}
        aria-pressed={data.state.answers[q.id]===i} className="block w-full rounded border p-3 text-left aria-pressed:bg-blue-100"
        onClick={()=>send('answer',i)}>{label} · <span lang="mr">{q.options.mr[i]}</span></button>)}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy||!index} onClick={()=>setIndex(index-1)}>Previous</Button>
        <Button disabled={busy||index===24} onClick={()=>setIndex(index+1)}>Next</Button>
        <Button disabled={busy||!remaining} onClick={()=>{if(window.confirm('Submit saved answers and finish?')) void send('finish');}}>Finish</Button>
      </div>
    </>}
    {error&&<div role="alert">{error} {data&&<Button disabled={busy} onClick={()=>send('status')}>Refresh attempt</Button>}</div>}
  </div>;
}
