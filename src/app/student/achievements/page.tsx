'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/firebase';
import {StudentAchievementSummaryV12} from '@/components/student-achievement-summary-v12';
import {StudentCertificateGalleryV12} from '@/components/student-certificate-gallery-v12';
import type {recognitionHistory} from '@/lib/recognition-history-v12';
import type {certificateGallery} from '@/lib/certificate-gallery-v12';
type Data={summary:ReturnType<typeof recognitionHistory>;certificates:ReturnType<typeof certificateGallery>};
function Dashboard({getToken}:{getToken:()=>Promise<string>}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');
 void (async()=>{try{const token=await getToken();const r=await fetch('/api/student/achievements',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Unable to load achievements');const d=await r.json();if(!controller.signal.aborted)setData(d);}catch{if(!controller.signal.aborted)setError('Unable to load achievements');}})();
 return ()=>controller.abort();
 },[revision,getToken]);
 return <main className="mx-auto max-w-5xl space-y-6 p-4"><h1 className="text-2xl font-bold">My academic achievements</h1><button onClick={()=>setRevision(v=>v+1)}>Refresh</button>{error?<p role="alert">{error}</p>:!data?<p role="status">Loading…</p>:<><StudentAchievementSummaryV12 summary={data.summary}/><StudentCertificateGalleryV12 items={data.certificates.map(c=>({...c,downloadAllowed:false}))} onDownload={()=>{}}/><p>Certificate PDF download is not available yet.</p></>}</main>;
}
export default function StudentAchievementsPage(){
 const {user,loading,isResolved}=useAuth();
 const getToken=useStableToken(user);
 if(loading||!isResolved)return <p role="status">Loading…</p>;
 if(!user)return <p>Please sign in to view your achievements.</p>;
 return <Dashboard key={user.uid} getToken={getToken}/>;
}
import {useCallback} from 'react';
function useStableToken(user:{getIdToken:()=>Promise<string>}|null|undefined){return useCallback(()=>{if(!user)throw Error('Sign in required');return user.getIdToken();},[user]);}
