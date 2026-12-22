'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useAuth} from '@/firebase';
import {formatINR,type SponsorPackage} from '@/lib/sponsorship-management';
import {QUIZCLASH_POOL_GROUPS,QUIZCLASH_PRIZE_SHARES} from '@/lib/quizclash-prize-policy-v12';
import {HeartHandshake,Trophy,ShieldCheck,ArrowLeft} from 'lucide-react';
type Pledge={id:string;kind:string;brandName:string;packageName:string;amountPaise:number;status:string;createdAt:string;paymentAuthorized:boolean;paymentCycle:string|null;reference:string|null;verifiedAt:string|null;publicBrandApproved:boolean;brandConsent:boolean;decisionReason:string|null;payment:{upiId:string;payeeName:string}|null};
type Report={collectionOpen:boolean;packages:SponsorPackage[];brands?:string[];pledges?:Pledge[];limited?:boolean};
const input='w-full rounded-lg border bg-background px-3 py-2 text-sm';
const primary='inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50';
export default function SponsorshipPage(){
 const {user,isAdmin,isResolved}=useAuth();
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [contactName,setContact]=useState(''),[brandName,setBrand]=useState(''),[kind,setKind]=useState<'IBA'|'EXTERNAL'>('EXTERNAL');
 const [packageId,setPackage]=useState('custom'),[amount,setAmount]=useState(''),[adultConsent,setAdult]=useState(false),[brandConsent,setConsent]=useState(false);
 const requestId=useRef<string|null>(null);
 const [proof,setProof]=useState<Record<string,{reference:string;date:string}>>({});
 const load=async()=>{
  try{
   const r=await fetch('/api/sponsorship',{headers:user&&!isAdmin?{Authorization:'Bearer '+await user.getIdToken()}:{},cache:'no-store'});
   const j=await r.json();if(!r.ok)throw Error(j.error);setReport(j);
  }catch(e){setReport(null);setError(e instanceof Error?e.message:'Unable to load sponsorship.');}
 };
 useEffect(()=>{setReport(null);setError('');if(isResolved)void load();},[user,isAdmin,isResolved]);
 const action=async(body:Record<string,unknown>)=>{
  if(!user||busy)return false;
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/sponsorship',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json();if(!r.ok)throw Error(j.error);await load();return true;
  }catch(e){setError(e instanceof Error?e.message:'Request failed.');return false;}
  finally{setBusy(false);}
 };
 const pledge=async(e:React.FormEvent)=>{
  e.preventDefault();if(!requestId.current)requestId.current=crypto.randomUUID();
  if(await action({action:'pledge',requestId:requestId.current,contactName,brandName,kind,packageId,amount,adultConsent,brandConsent})){requestId.current=null;setAmount('');setAdult(false);setConsent(false);}
 };
 return <main className="mx-auto max-w-6xl px-4 py-8 space-y-7">
  <Link href="/" className="inline-flex items-center gap-2 text-sm text-primary"><ArrowLeft size={16}/> Back to VIDYA EDUCARE</Link>
  <header className="rounded-[2rem] bg-gradient-to-br from-indigo-950 via-indigo-900 to-emerald-900 p-6 md:p-12 text-white space-y-4">
   <HeartHandshake className="h-10 w-10 text-emerald-200"/><h1 className="text-3xl md:text-5xl font-black">QuizClash Sponsorship Program</h1><p className="max-w-2xl text-indigo-100 text-lg">Support student learning. Help build transparent competition prize funds for Standards 4–12, including six HSC stream-wise groups.</p><p className="text-emerald-100">विद्यार्थ्यांच्या शैक्षणिक प्रगतीसाठी ऐच्छिक प्रायोजकत्व.</p>
   <div className="grid grid-cols-2 gap-3 max-w-xl"><div className="rounded-xl bg-white/10 p-4"><b className="text-3xl">80%</b><p>Student prize fund</p></div><div className="rounded-xl bg-white/10 p-4"><b className="text-3xl">20%</b><p>Platform share</p></div></div>
   <p className="text-xs text-indigo-200">Prize allocations and cash payouts are separate. Competition rewards and settlement remain subject to existing approval and activation safeguards. No mandatory sponsorship or student entry fee.</p>
  </header>
  <div className="grid gap-4 md:grid-cols-2">
   <section className="rounded-2xl border bg-card p-5 space-y-3"><h2 className="font-bold text-xl flex items-center gap-2"><Trophy size={20}/> 13 prize groups</h2><div className="grid sm:grid-cols-2 gap-2">{QUIZCLASH_POOL_GROUPS.map(g=><p className="rounded-lg bg-muted p-2 text-sm" key={g.id}>{g.label}</p>)}</div><p className="text-sm text-muted-foreground">Top five proposed shares: {QUIZCLASH_PRIZE_SHARES.join('%, ')}%. Minimum qualifying score: 21/25.</p></section>
   <section className="rounded-2xl border bg-card p-5 space-y-3"><h2 className="font-bold text-xl flex items-center gap-2"><ShieldCheck size={20}/> Transparent contributions</h2><p className="text-sm">IBA and external sponsorship is voluntary. IBA minimum ₹10; external custom contributions start at ₹1. Fund cycles: 1–15 and 16–month end (IST).</p><p className="text-sm">Payment receipt verification is performed by finance administrators. Pledges are not receipts; only independently verified payments count towards the prize fund. No wallet balance or IBA commission is credited.</p><p className="font-semibold">{report?report?.collectionOpen?'Sponsorship payment collection is open.':'Now accepting sponsorship pledges; payment collection is not yet open.':'Checking collection status…'}</p>{report?.brands?.length? <><h3 className="font-semibold">Recognised sponsors</h3><div className="flex flex-wrap gap-2">{report.brands.map(b=><span key={b} className="rounded-full border px-3 py-1 font-medium text-sm">{b}</span>)}</div></>:null}</section>
  </div>
  {error&&<p className="rounded-lg border border-destructive p-3 text-destructive" role="alert">{error}</p>}
  {!isResolved?<p>Checking your account…</p>:isAdmin?<Link href="/admin/payments/sponsorship" className={primary}>Manage sponsorships</Link>:!user?<section className="rounded-2xl border p-6 space-y-3"><h2 className="text-xl font-bold">Become a sponsor</h2><p>Sign into a registered adult account to create a voluntary pledge.</p><div className="flex flex-wrap gap-3"><Link className={primary} href="/login" onClick={()=>sessionStorage.setItem('postLoginPath','/sponsorship')}>Sign in</Link><Link className="rounded-lg border px-4 py-2" href="/signup" onClick={()=>sessionStorage.setItem('postLoginPath','/sponsorship')}>Register</Link></div></section>:<>
   <form onSubmit={pledge} className="rounded-2xl border bg-card p-5 space-y-4"><h2 className="text-xl font-bold">Create a sponsorship pledge</h2><p className="text-sm text-muted-foreground">A pledge does not transfer money. No sponsorship is required for learning or competition participation.</p>
    <div className="grid gap-4 md:grid-cols-2">
     <label className="space-y-1 text-sm font-medium">Contact name<input required maxLength={100} className={input} value={contactName} onChange={e=>setContact(e.target.value)}/></label>
     <label className="space-y-1 text-sm font-medium">Sponsor / organisation display name<input required maxLength={100} className={input} value={brandName} onChange={e=>setBrand(e.target.value)}/></label>
     <label className="space-y-1 text-sm font-medium">Sponsor type<select className={input} value={kind} onChange={e=>setKind(e.target.value as 'IBA'|'EXTERNAL')}><option value="EXTERNAL">External sponsor</option><option value="IBA">IBA (voluntary)</option></select></label>
     <label className="space-y-1 text-sm font-medium">Contribution<select className={input} value={packageId} onChange={e=>setPackage(e.target.value)}><option value="custom">Custom voluntary amount</option>{report?.packages.filter(p=>kind!=='IBA'||p.amountPaise>=1000).map(p=><option key={p.id} value={p.id}>{p.name} — {formatINR(p.amountPaise)}</option>)}</select></label>
     {packageId==='custom'&&<label className="space-y-1 text-sm font-medium">Amount (₹)<input required type="number" min={kind==='IBA'?10:1} step="0.01" className={input} value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
    </div>{packageId!=='custom'&&<p className="text-sm">{report?.packages.find(p=>p.id===packageId)?.description}</p>}
    <label className="flex gap-2 items-start text-sm"><input required type="checkbox" checked={adultConsent} onChange={e=>setAdult(e.target.checked)}/> I am an adult creating a voluntary sponsorship pledge and understand the 80:20 allocation and verification process.</label>
    <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={brandConsent} onChange={e=>setConsent(e.target.checked)}/> Allow administration to publish my sponsor display name after verified payment (optional; may be withdrawn).</label>
    <button className={primary} disabled={busy||!report||!adultConsent}>Create pledge</button>
   </form>
   <section className="space-y-4"><h2 className="font-bold text-xl">My sponsorships</h2>{report?.limited&&<p className="text-sm">Showing a bounded sample of 100 records.</p>}{!report?.pledges?.length&&<p className="text-sm text-muted-foreground">No sponsorship pledges yet.</p>}
    {report?.pledges?.map(p=><article key={p.id} className="rounded-2xl border bg-card p-5 space-y-3">
      <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-bold text-lg">{p.brandName}</h3><p className="text-sm text-muted-foreground">{p.packageName} · {p.kind}</p></div><div className="text-right"><p className="font-bold">{formatINR(p.amountPaise)}</p><p className="text-sm">{p.status}</p></div></div>
      {p.paymentCycle&&<p className="text-sm">Cycle: {p.paymentCycle}</p>}{p.decisionReason&&<p className="text-sm">{p.decisionReason}</p>}
      {p.status==='PLEDGED'&&!p.paymentAuthorized&&<div className="flex flex-wrap gap-2">{report?.collectionOpen&&<button disabled={busy} className={primary} onClick={()=>action({action:'authorize',id:p.id})}>Prepare UPI payment</button>}<button className="rounded-lg border px-3 py-2" disabled={busy} onClick={()=>action({action:'cancel',id:p.id})}>Cancel pledge</button></div>}
      {p.status==='PLEDGED'&&p.paymentAuthorized&&<div className="rounded-xl border p-4 space-y-3">
       {p.payment?<><p className="font-semibold">Pay only the exact contribution to the dedicated sponsorship UPI.</p><p className="break-all text-sm">Payee: {p.payment.payeeName} · {p.payment.upiId}</p><a className={primary} href={'upi://pay?pa='+encodeURIComponent(p.payment.upiId)+'&pn='+encodeURIComponent(p.payment.payeeName)+'&am='+(p.amountPaise/100).toFixed(2)+'&cu=INR&tn='+encodeURIComponent('VIDYA EDUCARE Sponsorship')}>Open UPI app</a><p className="text-xs text-muted-foreground">Verify receiver and amount in your UPI app before authorising. Do not pay twice.</p></>:<p className="text-sm">New payments are paused; if you already paid, submit the bank reference below.</p>}
       <div className="grid sm:grid-cols-2 gap-2"><label className="text-sm">Bank UTR<input className={input} value={proof[p.id]?.reference??''} maxLength={64} onChange={e=>setProof(v=>({...v,[p.id]:{reference:e.target.value,date:v[p.id]?.date??''}}))}/></label><label className="text-sm">Bank payment date (IST)<input type="date" className={input} value={proof[p.id]?.date??''} onChange={e=>setProof(v=>({...v,[p.id]:{reference:v[p.id]?.reference??'',date:e.target.value}}))}/></label></div>
       <button disabled={busy||!proof[p.id]?.reference||!proof[p.id]?.date} className={primary} onClick={()=>action({action:'proof',id:p.id,...proof[p.id]})}>Submit bank reference for review</button>
      </div>}
      {p.status==='PENDING'&&<p className="text-sm">Awaiting independent bank verification. No allocation has been made.</p>}
      {p.status==='VERIFIED'&&<div className="rounded-xl bg-muted p-3 text-sm"><b>Verified sponsorship acknowledgement</b><p>Reference: {p.id.slice(0,12)} · {formatINR(p.amountPaise)}</p><p>Bank verification recorded {p.verifiedAt?.slice(0,10)}. Accounting allocation only; not a tax certificate or reward payout.</p><button className="underline mt-2" onClick={()=>window.print()}>Print acknowledgement</button></div>}
      {p.brandConsent&&<button className="text-sm underline" disabled={busy} onClick={()=>action({action:'withdrawBrand',id:p.id})}>Withdraw public name consent</button>}
    </article>)}
   </section>
  </>}
  <footer className="text-sm text-muted-foreground">For sponsor enquiries: Call / WhatsApp <a className="underline" href="tel:9167992350">9167992350</a></footer>
 </main>;
}
