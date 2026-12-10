'use client';
import {useEffect,useState} from 'react';
import {QuizClashStudentV12} from '@/components/quizclash-student-v12';
import {StudentRankingV12} from '@/components/student-ranking-v12';
import {StudentPerformanceV12} from '@/components/student-performance-v12';
import {useAuth} from '@/firebase';
import {StudentAchievementSummaryV12} from '@/components/student-achievement-summary-v12';
import {StudentCertificateGalleryV12} from '@/components/student-certificate-gallery-v12';
import type {recognitionHistory} from '@/lib/recognition-history-v12';
import type {certificateGallery} from '@/lib/certificate-gallery-v12';
type Data={summary:ReturnType<typeof recognitionHistory>;certificates:ReturnType<typeof certificateGallery>};
function Dashboard({getToken,studentId}:{getToken:()=>Promise<string>;studentId:string}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');
 void (async()=>{try{const token=await getToken();const r=await fetch('/api/student/achievements?studentId='+encodeURIComponent(studentId),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Unable to load achievements');const d=await r.json();if(!controller.signal.aborted)setData(d);}catch{if(!controller.signal.aborted)setError('Unable to load achievements');}})();
 return ()=>controller.abort();
 },[revision,getToken,studentId]);
 return <main className="mx-auto max-w-5xl space-y-6 p-4"><h1 className="text-2xl font-bold">My academic achievements</h1><button onClick={()=>setRevision(v=>v+1)}>Refresh</button>{error?<p role="alert">{error}</p>:!data?<p role="status">Loading…</p>:<><StudentAchievementSummaryV12 summary={data.summary}/><StudentCertificateGalleryV12 items={data.certificates.map(c=>({...c,downloadAllowed:false}))} onDownload={()=>{}}/><p>Certificate PDF download is not available yet.</p></>}</main>;
}
export default function StudentAchievementsPage(){
 const {user,loading,isResolved}=useAuth();
 const getToken=useStableToken(user);
 if(loading||!isResolved)return <p role="status">Loading…</p>;
 if(!user)return <p>Please sign in to view your achievements.</p>;
 return <StudentSelector key={user.uid} getToken={getToken}/>;
}
import {useCallback} from 'react';
function useStableToken(user:{getIdToken:()=>Promise<string>}|null|undefined){return useCallback(()=>{if(!user)throw Error('Sign in required');return user.getIdToken();},[user]);}

function StudentSelector({getToken}:{getToken:()=>Promise<string>}){
 const [students,setStudents]=useState<{id:string;name:string}[]|null>(null);
 const [selected,setSelected]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();
 void(async()=>{try{const token=await getToken();const r=await fetch('/api/student/achievements?view=students',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Unable to load students');const d=await r.json();if(!controller.signal.aborted){setStudents(d.students);setSelected(d.students.length===1?d.students[0].id:'');}}catch{if(!controller.signal.aborted)setError('Unable to load students');}})();
 return ()=>controller.abort();
 },[getToken]);
 if(error)return <p role="alert">{error}</p>;
 if(!students)return <p role="status">Loading students…</p>;
 if(!students.length)return <p>No active student profiles.</p>;
 return <section className="mx-auto max-w-5xl p-4"><label htmlFor="achievement-student">Select student</label><select id="achievement-student" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose student</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>{selected&&<div key={selected}><StudentPerformanceV12 studentId={selected} getToken={getToken}/><StudentRankingV12 studentId={selected} getToken={getToken}/><QuizClashStudentV12 studentId={selected} getToken={getToken}/><Dashboard studentId={selected} getToken={getToken}/></div>}</section>;
}
