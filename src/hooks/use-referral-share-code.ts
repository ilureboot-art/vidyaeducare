'use client';
import {useEffect,useState} from 'react';
import {doc,getDoc} from 'firebase/firestore';
import {useAuth,useDb} from '@/firebase';
import {registrationReferralCode} from '@/lib/registration-referral-promotion';
export function useReferralShareCode(){
 const {user}=useAuth(); const db=useDb();
 const [state,setState]=useState<{uid:string;code:string}|null>(null);
 useEffect(()=>{let active=true; if(!user||!db){setState(null);return;}
 getDoc(doc(db,'wallets',user.uid)).then(s=>{if(active)setState({uid:user.uid,code:registrationReferralCode(s.data()?.referralCode)});}).catch(()=>{if(active)setState({uid:user.uid,code:''});});return()=>{active=false;};},[user,db]);
 return {code:state?.uid===user?.uid?state?.code||'':'',loading:!!user&&state?.uid!==user.uid,signedIn:!!user};
}
