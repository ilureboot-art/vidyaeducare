'use client';
import {useState,useEffect} from 'react';
import {useAuth} from '@/firebase';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {REFERRAL_BONUS_MODES,REFERRAL_BONUS_LABELS,referralBonusMessage,isReferralBonusMode,type ReferralBonusMode,type ReferralBonusPolicy} from '@/lib/referral-bonus-policy';
export function ReferralBonusSettings(){
 const {user}=useAuth();
 const [policy,setPolicy]=useState<ReferralBonusPolicy|null>(null);
 const [mode,setMode]=useState<ReferralBonusMode|null>(null);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{if(!user)return;let active=true;(async()=>{try{
  const token=await user.getIdToken();
  const r=await fetch('/api/admin/referral-policy',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const p=await r.json();
  if(!r.ok||!isReferralBonusMode(p.mode))throw Error(p.error||'Unable to load policy.');
  if(active){setPolicy(p);setMode(p.mode);setMessage('');}
 }catch(e){if(active)setMessage(e instanceof Error?e.message:'Unable to load policy.');}})();return()=>{active=false};},[user]);
 async function save(){
  if(!user||!policy||!mode||mode===policy.mode||saving)return;
  setSaving(true);setMessage('');
  try{
   const token=await user.getIdToken();
   const r=await fetch('/api/admin/referral-policy',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({mode,expectedVersion:policy.version})});
   const p=await r.json();if(!r.ok||!isReferralBonusMode(p.mode))throw Error(p.error||'Could not save policy.');
   setPolicy(p);setMode(p.mode);setMessage('Referral policy saved.');
  }catch(e){setMessage(e instanceof Error?e.message:'Could not save policy.');}finally{setSaving(false);}
 }
 return <Card><CardHeader><CardTitle>Referral Bonus Controls</CardTitle><CardDescription>Exactly one mode can be active. This does not change IBA sales commission, ReferBolt premium cycles or past wallet transactions.</CardDescription></CardHeader><CardContent className="space-y-4">
  {policy?<><p className="font-semibold">Current: {REFERRAL_BONUS_LABELS[policy.mode]}</p><fieldset className="space-y-3" disabled={saving}><legend className="font-medium">Select referral bonus mode</legend>{REFERRAL_BONUS_MODES.map(value=><label key={value} className="flex gap-3 items-start rounded-lg border p-3 cursor-pointer"><input type="radio" name="referralBonusMode" checked={mode===value} onChange={()=>setMode(value)} className="mt-1"/><span>{REFERRAL_BONUS_LABELS[value]}</span></label>)}</fieldset>
  {mode&&<p className="text-sm text-muted-foreground">{referralBonusMessage(mode)} Changes apply to subsequent eligible events only; no retroactive credits.</p>}
  <Button onClick={save} disabled={saving||mode===policy.mode}>{saving?'Saving…':'Apply Bonus Policy'}</Button></>:<p>Loading referral policy…</p>}
  {message&&<p role="status" className="text-sm">{message}</p>}
 </CardContent></Card>;
}
