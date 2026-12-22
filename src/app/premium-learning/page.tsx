'use client';
import {useState,useEffect,Suspense} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useAuth} from '@/firebase';
import ProtectedRoute from '@/components/ProtectedRoute';
import UserLayout from '@/components/UserLayout';
import {premiumFeatures,nextPractice,nextDifficulty,type Mistake,type Metric} from '@/lib/premium-learning';
import type {PremiumLearningData} from '@/lib/premium-learning-server';
import {BrainCircuit,BookOpen,ChartNoAxesCombined,CalendarDays,Target,Users,ArrowLeft,RefreshCcw} from 'lucide-react';

const date=(n:number)=>new Date(n).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'});
const section='rounded-2xl border bg-card p-5 md:p-7 space-y-4 shadow-sm';
const button='rounded-xl bg-primary px-4 py-2 text-primary-foreground font-semibold disabled:opacity-50';
function Hub(){
  const {user}=useAuth();
  const studentId=useSearchParams().get('studentId')??'';
  const [data,setData]=useState<PremiumLearningData|null>(null);
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
  const [lang,setLang]=useState<'en'|'mr'>('en');
  const [loading,setLoading]=useState(true);
  const [clock,setClock]=useState(Date.now());
  useEffect(()=>{
    setData(null);setMessage('');setLoading(true);
    if(!user||!studentId){setLoading(false);return;}
    let active=true;
    const controller=new AbortController();
    (async()=>{
      try{
        const r=await fetch('/api/student/premium-learning?studentId='+encodeURIComponent(studentId),{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store',signal:controller.signal});
        const json=await r.json();
        if(!r.ok)throw Error(json.error||'Learning hub unavailable.');
        if(active){setData(json);setClock(Date.now());setLang(json.student.language==='Marathi'?'mr':'en');}
      }catch(e){if(active)setMessage(e instanceof Error?e.message:'Learning hub unavailable.');}
      finally{if(active)setLoading(false);}
    })();
    return ()=>{active=false;controller.abort();};
  },[user,studentId,reload]);
  useEffect(()=>{
    if(!data)return;
    const expires=Date.parse(data.student.expiresAt);
    const tick=()=>{const now=Date.now();setClock(now);if(now>=expires){setData(null);setMessage('Subscription expired. Renew to access premium learning.');}};
    const timer=setInterval(tick,1000);
    const refresh=()=>{if(document.visibilityState==='visible'){tick();setReload(v=>v+1);}};
    document.addEventListener('visibilitychange',refresh);
    // Revalidate revocation and administrator switches periodically.
    const authTimer=setInterval(()=>setReload(v=>v+1),300000);
    tick();
    return ()=>{clearInterval(timer);clearInterval(authTimer);document.removeEventListener('visibilitychange',refresh);};
  },[data]);
  const t=(en:string,mr:string)=>lang==='mr'?mr:en;
  if(!studentId)return <main className="max-w-3xl mx-auto p-6 space-y-4"><h1 className="text-3xl font-bold">Premium Learning Hub</h1><p>Select your student from the Profile page.</p><Link className={button} href="/profile">Open Profile</Link></main>;
  if(loading)return <p role="status" className="p-8 text-center">Loading secure learning insights…</p>;
  if(!data||clock>=Date.parse(data.student.expiresAt))return <main className="max-w-3xl mx-auto p-6 space-y-4"><h1 className="text-3xl font-bold">Premium Learning Hub</h1><p role="alert">{message||'An active paid subscription is required.'}</p><Link href="/profile" className={button}>Back to Profile</Link><button className="ml-3 underline" onClick={()=>setReload(v=>v+1)}>Retry</button></main>;
  const titles=(key:string)=>{const f=premiumFeatures.find(v=>v.key===key);return f?f[lang]:key;};
  const metricList=(rows:Metric[])=>rows.length?<div className="grid gap-3">{rows.map(r=><div key={r.label}><div className="flex justify-between gap-2 text-sm"><span className="font-medium">{r.label}</span><span>{r.correct}/{r.total} · {r.accuracy}%</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:r.accuracy+'%'}}/></div><p className="text-xs text-muted-foreground">{r.attempts} {t('verified attempts','सत्यापित चाचण्या')}</p></div>)}</div>:<p className="text-sm text-muted-foreground">{t('Not enough verified assessment evidence yet.','अद्याप पुरेशी सत्यापित चाचणी माहिती उपलब्ध नाही.')}</p>;
  return <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><Link href="/profile" className="flex items-center gap-2 text-primary text-sm"><ArrowLeft size={16}/>{t('Student profile','विद्यार्थी प्रोफाइल')}</Link><div className="flex gap-2"><button className="border rounded-lg px-3 py-2 text-sm" onClick={()=>setLang(lang==='en'?'mr':'en')}>{lang==='en'?'मराठी':'English'}</button><button aria-label="Refresh" className="border rounded-lg px-3 py-2" onClick={()=>setReload(v=>v+1)}><RefreshCcw size={16}/></button></div></div>
    <header className="rounded-3xl bg-gradient-to-br from-indigo-950 to-indigo-700 p-7 md:p-10 text-white space-y-3"><p className="text-sm text-indigo-200">{t('Paid student learning tools','सशुल्क विद्यार्थ्यांसाठी विशेष सुविधा')}</p><h1 className="text-3xl md:text-4xl font-black">Premium Learning Hub</h1><p className="text-lg">{data.student.name} · {data.student.standard} {data.student.stream}</p><p className="text-sm">{t('Subscription valid until','सदस्यत्व वैधता')} {date(Date.parse(data.student.expiresAt))}</p><p className="text-xs text-indigo-100">{t('Personalised from verified results. Recommendations are data-driven, not teacher grades.','सत्यापित निकालांवर आधारित वैयक्तिक शिफारसी; शिक्षकांचे गुणांकन नाही.')}</p></header>
    <p className="text-sm text-muted-foreground">{data.evidenceCount} {t('verified MockArena / QuizClash attempts in this report. GK is excluded.','सत्यापित MockArena / QuizClash चाचण्या. GK वगळले आहे.')}{data.limited&&t(' Limited sample (up to 30 per assessment type).',' मर्यादित नमुना (प्रति प्रकार ३० पर्यंत).')}</p>
    {!Object.values(data.flags).some(Boolean)&&<p role="status">{t('Premium features are temporarily disabled by administration.','प्रशासनाने विशेष सुविधा तात्पुरत्या बंद केल्या आहेत.')}</p>}
    <div className="grid gap-5 lg:grid-cols-2">
      {data.weaknesses&&<section className={section}><h2 className="flex gap-2 items-center font-bold text-xl"><BrainCircuit size={21}/>{titles('weakness')}</h2><p className="text-sm text-muted-foreground">{t('Subjects below your accuracy goal','लक्ष्यापेक्षा कमी अचूकता असलेले विषय')} ({data.target}%)</p>{metricList(data.weaknesses)}{data.chapters&&data.chapters.length>0&&<><h3 className="font-semibold">{t('Verified chapter insights','सत्यापित पाठ विश्लेषण')}</h3>{metricList(data.chapters)}</>}</section>}
      {data.analytics&&<section className={section}><h2 className="flex gap-2 items-center font-bold text-xl"><ChartNoAxesCombined size={21}/>{titles('analytics')}</h2><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted/40 p-4"><p className="text-xs">{t('Weighted accuracy','एकत्रित अचूकता')}</p><p className="text-2xl font-bold">{data.analytics.overall?data.analytics.overall.accuracy+'%':'—'}</p></div><div className="rounded-xl bg-muted/40 p-4"><p className="text-xs">{t('Average time','सरासरी वेळ')}</p><p className="text-2xl font-bold">{data.analytics.avgSeconds===null?'—':Math.round(data.analytics.avgSeconds/60)+' min'}</p></div></div>{metricList(data.analytics.subjects)}<h3 className="font-semibold">{t('Recent performance','अलीकडील कामगिरी')}</h3>{data.analytics.latest.map(e=><div key={e.id} className="flex justify-between gap-2 border-b pb-2 text-sm"><span>{e.subject} · {date(e.date)}</span><b>{e.correct}/{e.total}</b></div>)}</section>}
      {data.parent&&<section className={section}><h2 className="flex gap-2 items-center font-bold text-xl"><Users size={21}/>{titles('parent')}</h2><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted/40 p-4"><p className="text-xs">{t('Below target','लक्ष्यापेक्षा कमी विषय')}</p><p className="text-2xl font-bold">{data.parent.belowTarget}</p></div><div className="rounded-xl bg-muted/40 p-4"><p className="text-xs">{t('Weekly practice goal','साप्ताहिक सराव लक्ष्य')}</p><p className="text-2xl font-bold">{data.parent.weeklyGoal}</p></div></div><p className="text-sm">{t('Discuss recent mistakes and protect a regular study time.','अलीकडील चुका समजून घ्या आणि नियमित अभ्यासाची वेळ ठरवा.')}</p>{data.parent.latest.map(e=><div key={e.id} className="flex justify-between gap-2 text-sm"><span>{e.subject} · {date(e.date)}</span><b>{e.correct}/{e.total}</b></div>)}</section>}
      {data.plan&&<section className={section}><h2 className="flex gap-2 items-center font-bold text-xl"><CalendarDays size={21}/>{titles('planner')}</h2><p className="text-sm text-muted-foreground">{t('Suggested sessions based on your study goals and results.','अभ्यासाचे लक्ष्य व निकालांवर आधारित सुचविलेले सत्र.')}</p>{data.plan.map(p=><div key={p.day} className="flex justify-between gap-3 rounded-xl border p-3 text-sm"><div><b>{t('Session','सत्र')} {p.day} · {p.subject||t('Choose a subject','विषय निवडा')}</b><p className="text-muted-foreground">{p.activity==='review'?t('Review concepts and mistakes','संकल्पना आणि चुका समजून घ्या'):t('Practice released questions','उपलब्ध प्रश्नांचा सराव')}</p></div><span className="shrink-0">{p.minutes} min</span></div>)}<Link href="/profile" className="text-sm text-primary underline">{t('Edit study goals in profile','प्रोफाइलमध्ये अभ्यासाचे लक्ष्य बदला')}</Link></section>}
    </div>
    {data.notebook&&<section className={section}><h2 className="flex gap-2 items-center font-bold text-xl"><BookOpen size={21}/>{titles('notebook')}</h2><p className="text-sm text-muted-foreground">{t('Only your own verified, approved and closed MockArena questions with no identified future reuse are displayed.','फक्त स्वतःच्या सत्यापित, मंजूर व पूर्ण झालेल्या आणि पुन्हा नियोजित नसलेल्या प्रश्नांची माहिती.')}</p>{!data.notebook.length?<p>{t('No reviewable mistakes yet. Complete eligible assessments to build your notebook.','अद्याप उजळणीसाठी पात्र चुका नाहीत. पात्र चाचण्या पूर्ण करा.')}</p>:data.notebook.map(q=><details className="border rounded-xl p-3" key={q.id}><summary className="cursor-pointer font-medium">{q.subject} · {q.text[lang]}</summary><p className="mt-2 text-sm">{t('Your answer','तुमचे उत्तर')}: {q.selectedIndex===null?t('Unanswered','अनुत्तरित'):q.options[lang][q.selectedIndex]}</p><p className="text-sm text-green-700 dark:text-green-400">{t('Correct option','योग्य पर्याय')}: {q.options[lang][q.correctIndex]}</p></details>)}</section>}
    {data.practice&&<Practice key={studentId+':'+reload} pool={data.practice} revision={data.flags.revision} adaptive={data.flags.adaptive} lang={lang}/>}
  </main>;
}
function Practice({pool,revision,adaptive,lang}:{pool:Mistake[];revision:boolean;adaptive:boolean;lang:'en'|'mr'}){
  const [mode,setMode]=useState<'revision'|'adaptive'|null>(null);
  const [level,setLevel]=useState<1|2|3>(2);
  const [seen,setSeen]=useState<string[]>([]);
  const [score,setScore]=useState(0);
  const [selected,setSelected]=useState<number|null>(null);
  const [question,setQuestion]=useState<Mistake|null>(null);
  const t=(en:string,mr:string)=>lang==='mr'?mr:en;
  const start=(m:'revision'|'adaptive')=>{setMode(m);setSeen([]);setScore(0);setLevel(2);setSelected(null);setQuestion(m==='adaptive'?nextPractice(pool,[],2):pool[0]??null);};
  const answer=(i:number)=>{if(selected!==null||!question)return;setSelected(i);if(i===question.correctIndex)setScore(v=>v+1);};
  const advance=()=>{if(!question||selected===null)return;const done=[...seen,question.id];const next=mode==='adaptive'?nextDifficulty(level,selected===question.correctIndex):level;setLevel(next);setSeen(done);setSelected(null);setQuestion(done.length>=10?null:mode==='adaptive'?nextPractice(pool,done,next):pool.find(x=>!done.includes(x.id))??null);};
  return <section className={section}><h2 className="flex items-center gap-2 text-xl font-bold"><Target size={21}/>{t('Revision & Adaptive Practice','उजळणी व प्रगतीनुसार सराव')}</h2><p className="text-sm text-muted-foreground">{t('Personal practice only. Up to 10 released questions; no ranking, rewards or financial effect. Difficulty is estimated from past performance. Session progress is temporary.','केवळ वैयक्तिक सराव. १० पर्यंत पात्र प्रश्न; क्रमवारी, बक्षिसे किंवा आर्थिक परिणाम नाहीत. कामगिरीवरून अवघडपणाचा अंदाज. सत्राची प्रगती तात्पुरती आहे.')}</p>
    {!pool.length?<p>{t('Complete eligible reviewed assessments to unlock revision questions.','उजळणीसाठी पात्र प्रश्न मिळविण्यासाठी चाचण्या पूर्ण करा.')}</p>:<div className="flex flex-wrap gap-2">{revision&&<button className={button} onClick={()=>start('revision')}>{t('Start Smart Revision','स्मार्ट उजळणी सुरू करा')}</button>}{adaptive&&<button className={button} onClick={()=>start('adaptive')}>{t('Start Adaptive Learning','प्रगतीनुसार सराव सुरू करा')}</button>}</div>}
    {mode&&question&&<div className="rounded-2xl border p-4 space-y-3"><p className="text-xs text-muted-foreground">{seen.length+1}/{Math.min(10,pool.length)} · {question.subject}{mode==='adaptive'?' · '+t('Practice level','सराव पातळी')+' '+level:''}</p><h3 className="font-bold">{question.text[lang]}</h3><div className="grid gap-2">{question.options[lang].map((o,i)=><button key={i} disabled={selected!==null} className={'rounded-xl border p-3 text-left '+(selected!==null&&i===question.correctIndex?'border-green-600 bg-green-500/10':selected===i?'border-red-500 bg-red-500/10':'hover:bg-muted')} onClick={()=>answer(i)}>{o}</button>)}</div>{selected!==null&&<><p role="status">{selected===question.correctIndex?t('Correct!','बरोबर!'):t('Correct option: ','योग्य पर्याय: ')+question.options[lang][question.correctIndex]}</p><button className={button} onClick={advance}>{t('Continue','पुढे')}</button></>}</div>}
    {mode&&!question&&<p role="status" className="font-bold">{t('Session complete','सत्र पूर्ण')}: {score}/{seen.length}</p>}
  </section>;
}
export default function PremiumLearningPage(){return <ProtectedRoute><UserLayout><Suspense fallback={<p className="p-8">Loading…</p>}><Hub/></Suspense></UserLayout></ProtectedRoute>;}
