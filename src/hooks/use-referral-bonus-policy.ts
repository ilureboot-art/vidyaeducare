'use client';
import {useEffect,useState} from 'react';
import {isReferralBonusMode,type ReferralBonusPolicy} from '@/lib/referral-bonus-policy';
export function useReferralBonusPolicy(){
 const [policy,setPolicy]=useState<ReferralBonusPolicy|null>(null);
 useEffect(()=>{let active=true;fetch('/api/referral/policy',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Policy unavailable');return r.json();}).then(p=>{if(active&&isReferralBonusMode(p.mode))setPolicy(p);}).catch(()=>{if(active)setPolicy(null);});return()=>{active=false};},[]);
 return policy;
}
