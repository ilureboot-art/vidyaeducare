'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/firebase';
import {formatINR,defaultSponsorConfig,type SponsorConfig,type SponsorPackage} from '@/lib/sponsorship-management';
type Row={id:string;brandName:string;contactName:string;kind:string;status:string;amountPaise:number;packageName:string;createdAt:string;paymentDate:string|null;reference:string|null;paymentCycle:string|null;payee:string|null;brandConsent:boolean;publicBrandApproved:boolean;decisionReason:string|null};
type Cycle={id:string;receivedPaise:number;verifiedCount:number;pendingCount:number;status:string;allocation:{groups:{id:string;label:string;poolPaise:number}[];totalPoolPaise:number;platformPaise:number;roundingPaise:number};frozenAt:string|null};
type Data={config:SponsorConfig;canConfigure:boolean;pledges:Row[];cycles:Cycle[];nextCursor:string|null};
const input='w-full rounded-lg border bg-background px-3 py-2 text-sm';
const button='rounded-lg bg-primary text-primary-foreground px-4 py-2 font-semibold text-sm disabled:opacity-50';
export default function SponsorshipAdmin(){
 const {user}=useAuth();
 const [data,setData]=useState<Data|null>(null),[config,setConfig]=useState<SponsorConfig>(defaultSponsorConfig),[attest,setAttest]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [review,setReview]=useState<Record<string,{reason:string;verifiedAmount:string;bankDate:string;bankReference:string;bankVerified:boolean}>>({});
 const [reconcile,setReconcile]=useState<Record<string,boolean>>({});
 const [history,setHistory]=useState<(string|null)[]>([]);
 const [cursor,setCursor]=useState<string|null>(null);
 async function load(c:string|null=null){
  if(!user)return;
  try{const r=await fetch('/api/admin/payments/sponsorship'+(c?'?cursor='+encodeURIComponent(c):''),{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});
   const x=await r.json();if(!r.ok)throw Error(x.error);setData(x);setConfig(x.config);setAttest(false);setCursor(c);
  }catch(e){setData(null);setMessage(e instanceof Error?e.message:'Unable to load sponsorship management.');}
 }
 useEffect(()=>{setData(null);if(user)void load();},[user]);
 const action=async(body:Record<string,unknown>)=>{
  if(!user||busy)return;setBusy(true);setMessage('');
  try{const r=await fetch('/api/admin/payments/sponsorship',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
   const x=await r.json();if(!r.ok)throw Error(x.error);await load(cursor);setMessage('Operation recorded successfully.');
  }catch(e){setMessage(e instanceof Error?e.message:'Operation failed.');}finally{setBusy(false);}
 };
 const updatePackage=(id:string,patch:Partial<SponsorPackage>)=>setConfig(c=>({...c,packages:c.packages.map(p=>p.id===id?{...p,...patch}:p)}));
 const updateReview=(id:string,patch:Partial<{reason:string;verifiedAmount:string;bankDate:string;bankReference:string;bankVerified:boolean}>)=>setReview(v=>({...v,[id]:{...(v[id]??{reason:'',verifiedAmount:'',bankDate:'',bankReference:'',bankVerified:false}),...patch}}));
 return <div className="max-w-7xl mx-auto space-y-6"><header><h1 className="text-3xl font-bold">Sponsorship Management</h1><p className="text-muted-foreground">Voluntary sponsorships · finance verification · 80:20 accounting · 13 separate prize groups.</p></header>
  {message&&<p role="status" className="rounded-lg border p-3">{message}</p>}
  {!data?<p className="text-sm">Loading authorised finance report…</p>:<>
   <section className="rounded-xl border bg-card p-5 space-y-3"><h2 className="font-bold text-xl">Collection status</h2><p className="font-semibold">{data.config.collectionOpen?'OPEN — dedicated sponsorship UPI enabled':'HOLD — pledges only; no payment instructions'}</p><p className="text-sm text-muted-foreground">No automatic bank charge, wallet mutation, commission, reward redemption or student eligibility change. A verified receipt contributes to accounting only.</p>
   {data.canConfigure&&<><form className="space-y-3" onSubmit={e=>{e.preventDefault();void action({action:'config',settings:config,collectionAttestation:attest});}}>
    <div className="grid gap-3 md:grid-cols-2"><label className="text-sm">Dedicated sponsorship UPI ID<input className={input} value={config.upiId} onChange={e=>setConfig(c=>({...c,upiId:e.target.value}))}/></label><label className="text-sm">Verified payee name<input className={input} value={config.payeeName} onChange={e=>setConfig(c=>({...c,payeeName:e.target.value}))}/></label></div>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={config.collectionOpen} onChange={e=>{setConfig(c=>({...c,collectionOpen:e.target.checked}));setAttest(false);}}/> Enable actual sponsorship payment instructions</label>
    {config.collectionOpen&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={attest} onChange={e=>setAttest(e.target.checked)}/> I confirm this is a dedicated sponsorship collection account, the payee is verified, collection terms have been approved, and finance will verify bank receipts and handle refunds before cycle closure.</label>}
    <h3 className="font-semibold">Optional sponsorship packages</h3><p className="text-xs text-muted-foreground">No default commercial tiers or prices are invented. Custom contributions remain available. Deactivate obsolete packages rather than deleting receipt history.</p>
    {config.packages.map(p=><div key={p.id} className="grid gap-2 md:grid-cols-4 border rounded-lg p-3"><label className="text-sm">Name<input maxLength={80} required className={input} value={p.name} onChange={e=>updatePackage(p.id,{name:e.target.value})}/></label><label className="text-sm">Amount (₹)<input required type="number" min="1" step="0.01" className={input} value={p.amountPaise/100} onChange={e=>{const n=Number(e.target.value);updatePackage(p.id,{amountPaise:Math.round(n*100)});}}/></label><label className="text-sm">Description<input maxLength={200} className={input} value={p.description} onChange={e=>updatePackage(p.id,{description:e.target.value})}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.active} onChange={e=>updatePackage(p.id,{active:e.target.checked})}/>Active</label></div>)}
    <div className="flex flex-wrap gap-2"><button disabled={config.packages.length>=15||busy} type="button" className="border rounded-lg px-3 py-2" onClick={()=>setConfig(c=>({...c,packages:[...c.packages,{id:crypto.randomUUID(),name:'',description:'',amountPaise:1000,active:false}]}))}>Add package</button><button className={button} disabled={busy||config.collectionOpen&&!attest}>Save configuration</button></div>
   </form></>}
   </section>
   <section className="rounded-xl border bg-card p-5 space-y-4"><h2 className="font-bold text-xl">Sponsorship ledger & bank verification</h2><p className="text-sm text-muted-foreground">50 recent records per page. Verify actual bank credit against the exact reference, date, payee and amount. Duplicate incoming references are blocked across wallet deposits and sponsorship.</p>
    {!data.pledges.length&&<p>No recorded pledges.</p>}
    {data.pledges.map(p=><article key={p.id} className="rounded-lg border p-4 space-y-3"><div className="flex flex-wrap justify-between gap-2"><div><b>{p.brandName}</b><p className="text-sm">{p.contactName} · {p.kind} · {p.packageName}</p><p className="text-xs text-muted-foreground">{p.id.slice(0,12)} · {p.createdAt.slice(0,10)}</p></div><div className="text-right"><b>{formatINR(p.amountPaise)}</b><p className="text-sm">{p.status}</p></div></div>
    {p.reference&&<p className="text-sm break-all">Submitted reference: {p.reference} · {p.paymentDate} · {p.payee} · Cycle {p.paymentCycle}</p>}
    {p.decisionReason&&<p className="text-sm">Decision: {p.decisionReason}</p>}
    {p.status==='PENDING'&&<div className="space-y-2"><div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Bank credited amount (₹)<input type="number" step="0.01" className={input} value={review[p.id]?.verifiedAmount??''} onChange={e=>updateReview(p.id,{verifiedAmount:e.target.value})}/></label><label className="text-sm">Bank date<input type="date" className={input} value={review[p.id]?.bankDate??''} onChange={e=>updateReview(p.id,{bankDate:e.target.value})}/></label><label className="text-sm">Verified bank reference<input className={input} value={review[p.id]?.bankReference??''} onChange={e=>updateReview(p.id,{bankReference:e.target.value})}/></label><label className="text-sm">Decision reason<input className={input} maxLength={500} value={review[p.id]?.reason??''} onChange={e=>updateReview(p.id,{reason:e.target.value})}/></label></div>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={review[p.id]?.bankVerified??false} onChange={e=>updateReview(p.id,{bankVerified:e.target.checked})}/> I independently verified the bank credit and dedicated payee account.</label>
      <div className="flex gap-2 flex-wrap"><button className={button} disabled={busy||!review[p.id]?.bankVerified||!review[p.id]?.reason||!review[p.id]?.verifiedAmount||!review[p.id]?.bankDate||!review[p.id]?.bankReference} onClick={()=>action({action:'verify',id:p.id,...review[p.id]})}>Verify and account receipt</button><button className="rounded-lg border px-3 py-2 text-sm" disabled={busy||!review[p.id]?.reason} onClick={()=>action({action:'reject',id:p.id,reason:review[p.id].reason})}>Reject proof</button></div>
    </div>}
    {p.status==='VERIFIED'&&p.brandConsent&&<button disabled={busy} className="underline text-sm" onClick={()=>action({action:'brand',id:p.id,approve:!p.publicBrandApproved})}>{p.publicBrandApproved?'Remove public sponsor name':'Approve sponsor name for homepage'}</button>}
    </article>)}
    <div className="flex gap-3">{history.length>0&&<button disabled={busy} className="underline" onClick={()=>{const c=history.at(-1)??null;setHistory(v=>v.slice(0,-1));void load(c);}}>Previous</button>}{data.nextCursor&&<button disabled={busy} className="underline" onClick={()=>{setHistory(v=>[...v,cursor]);void load(data.nextCursor);}}>Next</button>}</div>
   </section>
   <section className="rounded-xl border bg-card p-5 space-y-4"><h2 className="font-bold text-xl">Cycle allocation reports</h2><p className="text-sm text-muted-foreground">Verified receipts only. Equal allocation across 13 groups with rounding held separately. Freeze records accounting, not winner payout or wallet credit; no automatic carryover.</p>
    {!data.cycles.length&&<p>No payment cycles recorded.</p>}
    {data.cycles.map(c=><details key={c.id} className="border rounded-lg p-4"><summary className="cursor-pointer font-semibold">{c.id} · {c.status} · {formatINR(c.receivedPaise)} · Pending {c.pendingCount}</summary><div className="mt-3 grid gap-2 sm:grid-cols-3"><div className="bg-muted p-3 rounded"><p className="text-xs">13 group funds</p><b>{formatINR(c.allocation.totalPoolPaise)}</b></div><div className="bg-muted p-3 rounded"><p className="text-xs">Platform share</p><b>{formatINR(c.allocation.platformPaise)}</b></div><div className="bg-muted p-3 rounded"><p className="text-xs">Rounding held</p><b>{formatINR(c.allocation.roundingPaise)}</b></div></div><div className="grid gap-1 sm:grid-cols-2 mt-3">{c.allocation.groups.map(g=><div key={g.id} className="border rounded p-2 flex justify-between gap-2 text-sm"><span>{g.label}</span><b>{formatINR(g.poolPaise)}</b></div>)}</div><p className="mt-2 text-sm">Verified receipts: {c.verifiedCount}</p>
    {c.status==='OPEN'&&<div className="mt-3 space-y-2"><label className="flex gap-2 text-sm"><input type="checkbox" checked={reconcile[c.id]??false} onChange={e=>setReconcile(v=>({...v,[c.id]:e.target.checked}))}/> Bank statement fully reconciled, no pending or unreported payments or refunds; confirm closed cycle.</label><button className={button} disabled={busy||!reconcile[c.id]||c.pendingCount!==0} onClick={()=>action({action:'freeze',cycle:c.id,bankReconciled:reconcile[c.id]})}>Freeze accounting allocation</button></div>}
    </details>)}
   </section>
  </>}
 </div>;
}
