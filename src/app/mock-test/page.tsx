"use client";
import {Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {useAuth} from '@/firebase';
import ProtectedRoute from '@/components/ProtectedRoute';
import {Button} from '@/components/ui/button';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import Link from 'next/link';

type Question={id:string;text:{en:string;mr:string};options:{en:string[];mr:string[]}};
type ReviewQuestion=Question&{correctIndex:number;selectedIndex:number|null};
type Session={status:'ACTIVE'|'FINALIZED';questions?:Question[];answers?:Record<string,number>;deadline?:number;serverTime?:number;result?:{score:number;rawScore:number;totalQuestions:number};review?:ReviewQuestion[];reviewUnavailable?:boolean;metadata?:{contentLanguage?:string}|null};
function Arena(){
 const {user}=useAuth(),params=useSearchParams();
 const studentId=params.get('studentId'),testId=params.get('testId');
 const [session,setSession]=useState<Session|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[index,setIndex]=useState(0),[seconds,setSeconds]=useState(0);
 const clock=useRef(0),lock=useRef(false);
 const command=useCallback(async(action:string,extra:Record<string,unknown>={})=>{
  if(!user||!studentId||!testId||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const response=await fetch('/api/student/mock-attempt',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({studentId,testId,action,...extra}),cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Assessment unavailable');
   if(data.status==='ACTIVE'){clock.current=performance.now()+Math.max(0,data.deadline-data.serverTime);setSeconds(Math.ceil(Math.max(0,clock.current-performance.now())/1000));}
   setSession(data);
  }catch(e){setError(e instanceof Error?e.message:'Connection failed');}
  finally{lock.current=false;setBusy(false);}
 },[user,studentId,testId]);
 useEffect(()=>{if(user)void command('start');},[user,command]);
 useEffect(()=>{
  if(session?.status!=='ACTIVE')return;
  const timer=setInterval(()=>{const remaining=Math.max(0,Math.ceil((clock.current-performance.now())/1000));setSeconds(remaining);if(!remaining&&!lock.current)void command('status');},1000);
  return()=>clearInterval(timer);
 },[session?.status,command]);
 const questions=session?.questions||[],q=questions[index],englishOnly=session?.metadata?.contentLanguage==='en';
 return <Card className="w-full max-w-3xl mx-auto my-8"><CardHeader><CardTitle>Mock Test</CardTitle></CardHeader><CardContent className="space-y-4">
 {error&&<p role="alert">{error} <Button disabled={busy} onClick={()=>void command(session?'status':'start')}>Retry</Button></p>}
 {!session&&!error&&<p>Loading secure assessment...</p>}
 {session?.status==='FINALIZED'&&<><p>Accuracy: {session.result?.score}%</p><p>Marks: {session.result?.rawScore}/{session.result?.totalQuestions}</p><p>Competitive rewards are paused pending academic review.</p><Button disabled={busy} onClick={()=>void command('review')}>Review answers</Button><Link className="block underline" href="/ai-notes">AI Notes Generator</Link><Link className="block underline" href="/ai-tutor">AI Doubt Solver</Link><Link className="block underline" href="/profile">Historical results and performance</Link>{session.reviewUnavailable&&<p>Verified answer review is unavailable for this historical assessment. No answers have been guessed.</p>}{session.review?.map((item,n)=><section className="border rounded p-3" key={item.id}><h3>Question {n+1}: {englishOnly?item.text.en:item.text.mr}</h3>{!englishOnly&&<p>{item.text.en}</p>}<p>Your answer: {item.selectedIndex===null?'Unanswered':item.options.en[item.selectedIndex]}</p><p>Correct answer: {item.options.en[item.correctIndex]}</p></section>)}</>}
 {session?.status==='ACTIVE'&&q&&<><p>Time remaining: {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p><p>Question {index+1} of {questions.length}</p>{!englishOnly&&<p>{q.text.mr}</p>}<p>{q.text.en}</p>
 {q.options.en.map((option,i)=><Button key={i} className="w-full h-auto whitespace-normal" variant={session.answers?.[q.id]===i?'default':'outline'} disabled={busy||seconds===0} onClick={()=>void command('answer',{questionId:q.id,index:i})}>{englishOnly?option:q.options.mr[i]+' / '+option}</Button>)}
 <div className="flex flex-wrap gap-2"><Button disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)}>Previous</Button><Button disabled={busy||index===questions.length-1} onClick={()=>setIndex(i=>i+1)}>Next</Button><Button disabled={busy} onClick={()=>void command('finalize')}>Submit test</Button></div></>}
 <Link href="/profile">Back to students</Link>
 </CardContent></Card>;
}
export default function MockTestPage(){return <Suspense fallback={<p>Loading...</p>}><ProtectedRoute><Arena/></ProtectedRoute></Suspense>;}
