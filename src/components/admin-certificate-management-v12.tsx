'use client';
import {useState} from 'react';
type AuditRow={id:string;actorUid:string;reason:string;createdAt:string};
type Row={id:string;studentId:string;standard:number;type:string;status:string;issuedAt:string;revocationReason:string|null};
export function AdminCertificateManagementV12({getToken}:{getToken:()=>Promise<string>}){
 const [student,setStudent]=useState(''),[standard,setStandard]=useState(''),[status,setStatus]=useState(''),[resultId,setResultId]=useState(''),[reason,setReason]=useState(''),[selected,setSelected]=useState(''),[rows,setRows]=useState<Row[]>([]),[cursor,setCursor]=useState<string|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [audit,setAudit]=useState<AuditRow[]>([]),[auditId,setAuditId]=useState('');
 async function call(path:string,body?:object){
 const token=await getToken();
 const response=await fetch('/api/admin/certificates'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
 }
 async function run(work:()=>Promise<void>){setBusy(true);setMessage('');try{await work();}catch(e){setMessage(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}}
 async function load(next?:string){const p=new URLSearchParams();if(student)p.set('studentId',student);if(standard)p.set('standard',standard);if(status)p.set('status',status);if(next)p.set('cursor',next);const d=await call('?'+p);setRows(d.items);setCursor(d.nextCursor);}
 return <section className="space-y-4"><h1 className="text-xl font-bold">Certificate management</h1>
 <fieldset disabled={busy} className="space-y-2"><label>Student ID <input value={student} onChange={e=>{setStudent(e.target.value);setCursor(null);}}/></label><label>Standard <select value={standard} onChange={e=>{setStandard(e.target.value);setCursor(null);}}><option value="">All</option>{[4,5,6,7,8,9,10].map(n=><option key={n}>{n}</option>)}</select></label><label>Status <select value={status} onChange={e=>{setStatus(e.target.value);setCursor(null);}}><option value="">All</option><option>ACTIVE</option><option>REVOKED</option></select></label><button onClick={()=>void run(()=>load())}>Search</button>
 <div className="overflow-x-auto"><table><thead><tr>{['Student','Standard','Certificate','Status','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.studentId}</td><td>{r.standard}</td><td>{r.type}</td><td>{r.status}</td><td><button disabled={r.status!=='ACTIVE'} onClick={()=>{setSelected(r.id);setReason('');}}>Select for revocation</button><button type="button" onClick={()=>void run(async()=>{setAudit([]);setAuditId(r.id);const d=await call('/audit?certificateId='+encodeURIComponent(r.id));setAudit(d.items);})}>Audit history</button></td></tr>)}</tbody></table></div>
 <button disabled={!cursor} onClick={()=>void run(()=>load(cursor!))}>Next page</button>
 {auditId&&<section><h2>Revocation audit history</h2><p>{auditId}</p>{audit.length===0?<p>No audit records loaded.</p>:audit.map(a=><article key={a.id}><p>{a.createdAt} — {a.actorUid}</p><p>{a.reason}</p></article>)}<button type="button" onClick={()=>{setAuditId('');setAudit([]);}}>Close history</button></section>}
 <h2>Issue perfect score certificate</h2><label>Finalized result ID <input value={resultId} onChange={e=>setResultId(e.target.value)}/></label><button disabled={!resultId.trim()} onClick={()=>void run(async()=>{const d=await call('/issue',{type:'PERFECT_SCORE',resultId:resultId.trim()});setMessage(d.status);})}>Issue certificate</button>
 {selected&&<div><h2>Revoke certificate</h2><p>{selected}</p><label>Reason <textarea value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label><button disabled={!reason.trim()} onClick={()=>void run(async()=>{if(!window.confirm('Revoke this certificate?'))return;const d=await call('/revoke',{id:selected,reason});setSelected('');setMessage(d.status);await load();})}>Confirm revocation</button><button onClick={()=>setSelected('')}>Cancel</button></div>}
 </fieldset><p role="status">{busy?'Working…':message}</p></section>;
}
