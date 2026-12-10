'use client';
import {useEffect,useState} from 'react';
import type {academicPerformanceReport} from '@/lib/academic-performance-report-v12';
type Report=ReturnType<typeof academicPerformanceReport>;
export function StudentPerformanceV12({studentId,getToken}:{studentId:string;getToken:()=>Promise<string>}){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'numeric'}).formatToParts(new Date());
 const current=Number(parts.find(p=>p.type==='year')?.value)-(Number(parts.find(p=>p.type==='month')?.value)<6?1:0);
 const [year,setYear]=useState(current),[dimension,setDimension]=useState('subject'),[subject,setSubject]=useState(''),[access,setAccess]=useState('');
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();setReport(null);setError('');setSubject('');
 void(async()=>{try{const token=await getToken();const r=await fetch('/api/student/performance?studentId='+encodeURIComponent(studentId)+'&year='+year,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Report unavailable');const data=await r.json();if(!controller.signal.aborted)setReport(data);}catch{if(!controller.signal.aborted)setError('Unable to load performance report');}})();
 return ()=>controller.abort();},[studentId,year,getToken]);
 const subjects=[...new Set(report?.groups.filter(g=>g.dimension==='subject').map(g=>g.scope[3])??[])].sort();
 const subjectDimension=['subject','chapter','topic','concept'].includes(dimension);
 const rows=report?.groups.filter(g=>g.dimension===dimension&&(!access||g.scope[2]===access)&&(!subjectDimension||!subject||g.scope[3]===subject))??[];
 return <section className="space-y-4 rounded-lg border p-4"><h2 className="text-xl font-bold">Academic performance</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <label>Academic year <select className="block w-full rounded border bg-background p-2" value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:10},(_,i)=>current-i).map(y=><option key={y} value={y}>{y}–{y+1}</option>)}</select></label>
 <label>Report type <select className="block w-full rounded border bg-background p-2" value={dimension} onChange={e=>setDimension(e.target.value)}>{['subject','chapter','topic','concept','monthly','annual'].map(d=><option key={d} value={d}>{d}</option>)}</select></label>
 <label>Subject <select className="block w-full rounded border bg-background p-2" disabled={!subjectDimension} value={subject} onChange={e=>setSubject(e.target.value)}><option value="">All subjects</option>{subjects.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
 <label>Test category <select className="block w-full rounded border bg-background p-2" value={access} onChange={e=>setAccess(e.target.value)}><option value="">All categories</option><option value="FREE">Free</option><option value="PAID">Paid</option></select></label></div>
 {error?<p role="alert">{error}</p>:!report?<p role="status">Loading report…</p>:<><p>Finalized tests in academic year: {report.tests}</p>{!rows.length?<p>No results for selected filters.</p>:<div className="space-y-3">{rows.map(g=><article key={JSON.stringify([g.dimension,g.scope])} className="rounded border p-3"><h3 className="break-words font-medium">Standard {g.scope[0]} · {g.scope.slice(1).join(' · ')}</h3><p>{g.percentage.toFixed(2)}% correct</p><div role="img" aria-label={g.percentage.toFixed(2)+' percent correct'} className="h-3 overflow-hidden rounded bg-muted"><div className="h-full bg-primary" style={{width:g.percentage+'%'}}/></div><p className="text-sm">Total {g.counts.total} · Correct {g.counts.correct} · Incorrect {g.counts.incorrect} · Unanswered {g.counts.unanswered}</p></article>)}</div>}</>}
 </section>;
}
