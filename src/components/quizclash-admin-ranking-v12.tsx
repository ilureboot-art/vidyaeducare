'use client';
import {useState,useRef} from 'react';
type Snapshot={eventId:string;revision:string;status:string;registeredCount:number;finalizedCount:number;ranked:{studentId:string;medium:string;score:number;durationMs:number;rank:number}[]};
export function QuizClashAdminRankingV12({getToken}:{getToken:()=>Promise<string>}){
 const [event,E]=useState(''),[snapshot,S]=useState<Snapshot|null>(null),[busy,B]=useState(false),[error,J]=useState('');
 const lock=useRef(false);
 async function run(action:'preview'|'publish'){
 if(lock.current)return;lock.current=true;B(true);J('');
 try{const r=await fetch('/api/admin/quizclash-calendar/ranking',{method:'POST',headers:{Authorization:'Bearer '+await getToken(),'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({eventId:event,action,revision:snapshot?.revision})});const d=await r.json();if(!r.ok)throw Error(d.error||'Ranking unavailable');S(d);}
 catch(e){S(null);J(e instanceof Error?e.message:'Ranking unavailable');}finally{lock.current=false;B(false);}
 }
 return <section className="space-y-3 rounded border p-4"><h2 className="text-xl font-bold">QuizClash academic ranking</h2><p>Non-cash combined medium ranking. All started attempts must be finalized.</p><label>Competition ID<input className="block w-full rounded border bg-background p-2" disabled={busy} value={event} onChange={e=>{E(e.target.value);S(null);J('');}}/></label><button type="button" disabled={busy||!event.trim()} onClick={()=>void run('preview')}>Preview ranking</button>
 {snapshot&&<><p>Status: {snapshot.status} · Registered: {snapshot.registeredCount} · Finalized: {snapshot.finalizedCount} · Eligible: {snapshot.ranked.length}</p><p className="break-all">Revision: {snapshot.revision}</p><div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Rank</th><th>Student ID</th><th>Medium</th><th>Score</th><th>Duration (ms)</th></tr></thead><tbody>{snapshot.ranked.map(r=><tr key={r.studentId}><td>{r.rank}</td><td>{r.studentId}</td><td>{r.medium}</td><td>{r.score}/25</td><td>{r.durationMs}</td></tr>)}</tbody></table></div><button type="button" disabled={busy||snapshot.status!=='PREVIEW'||snapshot.eventId!==event} onClick={()=>{if(window.confirm('Publish provisional academic ranking?'))void run('publish')}}>Publish provisional ranking</button></>}
 {busy&&<p role="status">Processing…</p>}{error&&<p role="alert">{error}</p>}</section>;
}
