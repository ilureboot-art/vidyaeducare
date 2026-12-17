import {it,expect} from 'vitest';
import {bilingualColumns,importPairs,chapterBatch} from './academic-import';
import {annualCredit,annualPreview} from './annual-v122';
const row=(i:number)=>Object.fromEntries(bilingualColumns.map((name,j)=>[name,
  j<2?name+' '+i:j<10?String(j):String(j-8)]));
it('validates the production format and stages two sets of 25 without assigning dates',()=>{
  const rows=importPairs(bilingualColumns,Array.from({length:50},(_,i)=>row(i)));
  const meta=rows.map(()=>({textbook:'fixture',chapter:'1',concept:'fixture',en:'explanation',mr:'स्पष्टीकरण',difficulty:'easy',semanticApproved:true}));
  expect(chapterBatch(rows,rows.map(q=>q.id),meta).map(r=>r.length)).toEqual([25,25]);
  meta[1].semanticApproved=false;
  expect(()=>chapterBatch(rows,rows.map(q=>q.id),meta)).toThrow('semantic');
  expect(()=>importPairs(bilingualColumns,[row(3)],rows)).toThrow('repeats');
  expect(()=>importPairs(bilingualColumns,[{...row(2),correct_answer_mr:'9'}])).toThrow('matching');
  expect(()=>importPairs(bilingualColumns.slice(1),[row(1)])).toThrow('12-column');
});
it('credits exact paise only for valid amounts',()=>{
  expect(annualCredit(0.1,20)).toBe(0.3);
  expect(()=>annualCredit(0.001,10)).toThrow();
  expect(()=>annualCredit(100,0)).toThrow();
});

it('can give each subject equal weight independently of attempt count',()=>{
 const s={studentId:'fixture',year:2024,standard:5,eligible:true,finalized:true,kind:'mock' as const,score:25,subject:'Math'};
 const rows=[{...s,eventId:'1'},{...s,eventId:'2'},{...s,eventId:'3',score:0,subject:'Science'}];
 const rules={year:2024,standard:5,revision:'r',approved:true,minParticipation:1,qualifyingPercent:0,mockWeight:100,quizWeight:0,top:1,tie:'shared' as const};
 expect(annualPreview({...rules,method:'equal_subject_mean'},rows).standings[0].percent).toBe(50);
 expect(annualPreview(rules,rows).standings[0].percent).toBeCloseTo(66.667,2);
});
