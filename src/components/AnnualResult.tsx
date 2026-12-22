"use client";
import {useState} from 'react';
import {useAuth} from '@/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {istParts} from '@/lib/bulk-test-schedule';

type Published={revision:string;topRank:number|null;champion:boolean;
  standing:{participation:number;percent:number;qualified:boolean;mock:number;quiz:number;subjects:Record<string,number>}};
export function AnnualResult({studentId}:{studentId:string}){
  const {user}=useAuth();
  const date=istParts(new Date()).date;
  const [year,setYear]=useState(Number(date.slice(0,4))-(Number(date.slice(5,7))<4?2:1));
  const [standard,setStandard]=useState('');
  const [result,setResult]=useState<Published>();
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(false);
  return <details className="my-4 rounded border p-3">
    <summary>Annual championship results</summary>
    <div className="grid gap-2 py-3 sm:grid-cols-3">
      <label>Starting year<Input type="number" min="2000" max="2099" value={year} disabled={loading}
        onChange={e=>{setYear(Number(e.target.value));setResult(undefined);setNotice('');}}/></label>
      <label>Standard<select className="block w-full border p-2" value={standard} disabled={loading}
        onChange={e=>{setStandard(e.target.value);setResult(undefined);setNotice('');}}>
        <option value="">Choose</option>{[4,5,6,7,8,9,10,11,12].map(s=><option key={s}>{s}</option>)}
      </select></label>
      <Button type="button" disabled={!standard||!user||loading} onClick={async()=>{
        if(!user) return;
        setLoading(true);setResult(undefined);setNotice('');
        try{
          const params=new URLSearchParams({studentId,scope:year+'-'+standard});
          const res=await fetch('/api/student/championship?'+params,{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});
          if(!res.ok) throw Error();
          const data=await res.json();
          if(data.result) setResult(data.result);
          else setNotice('No published result for this selection.');
        }catch{setNotice('Unable to load your result.');}
        finally{setLoading(false);}
      }}>View result</Button>
    </div>
    <p role="status">{notice}</p>
    {result&&<div>
      <strong>{result.champion?'Annual Academic Champion':result.topRank?'Annual topper':result.standing.qualified?'Qualified':'Participation recorded'}</strong>
      {result.topRank&&<p>Rank {result.topRank}</p>}
      <p>Overall {result.standing.percent.toFixed(2)}% · {result.standing.participation} attempts</p>
      <p>Mock {result.standing.mock.toFixed(2)}% · QuizClash {result.standing.quiz.toFixed(2)}%</p>
      {Object.entries(result.standing.subjects).map(([subject,score])=><p key={subject}>{subject} {score.toFixed(2)}%</p>)}
      <small>Published revision {result.revision}</small>
    </div>}
  </details>;
}
