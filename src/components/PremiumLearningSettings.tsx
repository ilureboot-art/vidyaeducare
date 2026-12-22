'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/firebase';
import {premiumFeatures,type PremiumFlags} from '@/lib/premium-learning';
export default function PremiumLearningSettings(){
 const {user}=useAuth();
 const [flags,setFlags]=useState<PremiumFlags|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
   if(!user)return;
   let cancelled=false;
   (async()=>{try{
     const r=await fetch('/api/admin/premium-learning',{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});
     const x=await r.json();if(!r.ok)throw Error(x.error);if(!cancelled)setFlags(x.features);
   }catch{if(!cancelled)setMessage('Premium configuration unavailable.');}})();
   return ()=>{cancelled=true;};
 },[user]);
 const save=async()=>{
   if(!user||!flags)return;
   setBusy(true);setMessage('');
   try{
     const r=await fetch('/api/admin/premium-learning',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({features:flags})});
     const x=await r.json();if(!r.ok)throw Error(x.error);setFlags(x.features);setMessage('Premium learning settings saved.');
   }catch{setMessage('Unable to save premium settings.');}finally{setBusy(false);}
 };
 return <section className="rounded-xl border bg-card p-6 space-y-4"><h2 className="text-xl font-bold">Premium Learning Controls</h2><p className="text-sm text-muted-foreground">Available only to verified active paid student subscriptions. Does not control competition admission or rewards.</p>{flags&&<><div className="grid gap-3 sm:grid-cols-2">{premiumFeatures.map(f=><label key={f.key} className="flex items-center gap-3 rounded-lg border p-3"><input type="checkbox" checked={flags[f.key]} disabled={busy} onChange={e=>setFlags(prev=>prev?{...prev,[f.key]:e.target.checked}:null)}/>{f.en}</label>)}</div><button type="button" disabled={busy} onClick={save} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 font-semibold disabled:opacity-50">{busy?'Saving…':'Save Premium Settings'}</button></>}{message&&<p role="status">{message}</p>}</section>;
}
