'use client';
import {useEffect} from 'react';
import {useSearchParams} from 'next/navigation';
import {registrationReferralCode} from '@/lib/registration-referral-promotion';
export function ReferralCapture(){
 const params = useSearchParams();
 const code = registrationReferralCode(params.get('ref'));
 useEffect(()=>{if(code)try{sessionStorage.setItem('vidya-registration-referral',code);}catch{}},[code]);
 return null;
}
