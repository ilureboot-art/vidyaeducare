'use client';
import {useEffect,useState} from 'react';
type Ranking={kind:'monthly'|'annual';ready:boolean;closed:boolean;rank?:number|null;eligible?:boolean;score?:number;max?:number;required?:number;completed?:number;championCandidate?:boolean;completionCandidate?:boolean;blockers?:string[]};
export function StudentRankingV12({studentId,getToken}:{studentId:string;getToken:()=>Promise<string>}){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'numeric'}).formatToParts(new Date());
 const current=Number(parts.find(p=>p.type==='year')?.value)-(Number(parts.find(p=>p.type==='month')?.value)<6?1:0);
 const [year,setYear]=useState(current),[standard,setStandard]=useState(''),[month,setMonth]=useState('06');
 const [data,setData]=useState<Ranking|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{setData(null);setError('');setLoading(false);},[studentId,year,standard,month]);
 useEffect(()=>{if(!standard||revision===0)return;const controller=new AbortController();setLoading(true);setData(null);setError('');
 const params=new URLSearchParams({studentId,standard,year:String(year)});
 if(month!=='annual')params.set('month',String(year+(Number(month)<=3?1:0))+'-'+month);
 void(async()=>{try{const token=await getToken();const r=await fetch('/api/student/ranking?'+params.toString(),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Ranking unavailable');const result=await r.json();if(!controller.signal.aborted)setData(result);}catch{if(!controller.signal.aborted)setError('Unable to load ranking. Please retry.');}finally{if(!controller.signal.aborted)setLoading(false);}})();
 return ()=>controller.abort();},[revision,studentId,year,standard,month,getToken]);
 return <section className="space-y-4 rounded-lg border p-4"><h2 className="text-xl font-bold">Academic ranking and champion recognition</h2>
 <div className="grid gap-3 sm:grid-cols-3">
 <label>Academic year<select className="block w-full rounded border bg-background p-2" value={year} onChange={e=>{setRevision(0);setYear(Number(e.target.value));}}>{Array.from({length:10},(_,i)=>current-i).map(y=><option key={y} value={y}>{y}–{y+1}</option>)}</select></label>
 <label>Standard<select className="block w-full rounded border bg-background p-2" value={standard} onChange={e=>{setRevision(0);setStandard(e.target.value);}}><option value="">Select standard</option>{[4,5,6,7,8,9,10].map(s=><option key={s} value={s}>{s}</option>)}</select></label>
 <label>Period<select className="block w-full rounded border bg-background p-2" value={month} onChange={e=>{setRevision(0);setMonth(e.target.value);}}>{['06','07','08','09','10','11','12','01','02','03'].map(m=><option key={m} value={m}>{new Date(2020,Number(m)-1,1).toLocaleString('en',{month:'long'})}</option>)}<option value="annual">Annual</option></select></label></div>
 <button className="rounded border px-4 py-2" disabled={!standard||loading} onClick={()=>setRevision(v=>v+1)}>Load ranking</button>
 {loading?<p role="status">Loading ranking…</p>:error?<p role="alert">{error}</p>:data?<div className="space-y-2" aria-live="polite">
 <p>{!data.closed?'Academic period is still open':data.ready?'Ranking evidence ready for review':'Ranking pending verification'}</p>
 {data.kind==='monthly'?<><p className="text-2xl font-bold">{data.rank==null?'Rank not available':'Rank #'+data.rank}</p><p>Score: {data.score??0}/{data.max??0}{data.max? ' ('+((data.score??0)*100/data.max).toFixed(2)+'%)':''}</p><p>Required tests completed: {data.completed??0}/{data.required??0}</p><p>{data.eligible?'Participation and score eligibility met':'Eligibility not established'}</p>{data.ready&&data.rank===1&&<p>Monthly Topper candidate — certificate subject to approval.</p>}</>:<><p>{data.championCandidate?'Annual Champion candidate':'Annual Champion candidacy not established'}</p><p>{data.completionCandidate?'Academic Completion candidate':'Academic Completion candidacy not established'}</p></>}
 {!!data.blockers?.length&&<p>Academic evidence requires administrator review.</p>}<p className="text-sm text-muted-foreground">Ranking is not proof of certificate issuance. Check your certificate gallery for registered awards. Recognition has no cash value.</p></div>:<p>Select a period and standard to view your ranking.</p>}
 </section>;
}
