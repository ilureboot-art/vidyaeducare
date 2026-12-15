import {transition} from './quiz-session-v122';
import {reviewChapters} from './chapter-review';
import {expect,it} from 'vitest';
import {annualMockRows,calendar,chapterTitle,inventory} from './academic-v122';
import {freezeMixed} from './mixed-v122';
import {annualPreview} from './annual-v122';
import {startQuiz,finalizeQuiz,saveQuizAnswer} from './quizclash-assessment-v12';
import {permissionForAdminPath,adminPermissions} from './admin-permissions';

it.each([2025,2026,2027,2028,2030])('schedules June–March Sundays %i',year=>{
  const slots=calendar(year);
  expect(slots).toHaveLength(40);
  expect(slots[0].date.startsWith(year+'-06')).toBe(true);
  expect(slots[39].date.startsWith((year+1)+'-03')).toBe(true);
  slots.forEach((s,i)=>{
    expect(new Date(s.start).getUTCDay()).toBe(0);
    expect(Math.floor((Number(s.date.slice(-2))-1)/7)).toBe(i%4);
    expect(s.kind).toBe(i%2?'quiz':'mock');
    expect(s.start.endsWith('05:30:00.000Z')).toBe(true);
  });
});
it('allows full entry through 11:40 IST and expires at noon',()=>{
  const slot=calendar(2026)[1],start=Date.parse(slot.start),end=Date.parse(slot.close!),last=Date.parse(slot.lastEntry!);
  const questions=Array.from({length:25},(_,i)=>({id:String(i),correctIndex:0,optionCount:4}));
  expect(startQuiz(questions,start,start,end).deadline).toBe(start+1200000);
  const state=startQuiz(questions,last,start,end);
  expect(state.deadline).toBe(end);
  expect(()=>startQuiz(questions,last+1,start,end)).toThrow();
  expect(()=>saveQuizAnswer(questions,state,end,0,'1',1)).toThrow();
  expect(finalizeQuiz(questions,state,end+60000).result).toMatchObject({score:0,unanswered:25,durationMs:1200000});
});
it('preserves history and results, flags overbooking without mutating inputs',()=>{
  const rows=['old','protected','a','b','c'].map((id,i)=>({id,kind:'mock' as const,standard:'5',subject:'Math',duration:30,dateTime:i?'2026-06-06T10:00:00Z':'2025-06-01T10:00:00Z'}));
  const {manifest}=inventory(2026,[],rows,new Set(['mock/protected']),Date.parse('2026-06-01'));
  expect(manifest.filter(x=>x.status==='PRESERVE')).toHaveLength(2);
  expect(manifest.flatMap(x=>x.proposal?[x.proposal.date]:[])).toEqual(['2026-06-07','2026-06-21']);
  expect(rows[2].duration).toBe(30);
});
const chapter={part:'I',number:'2',mr:'संख्या',en:'Numbers',concepts:['count']};
it('shows all chapter labels in the selected language',()=>{
  expect(chapterTitle({testSetName:'A',chapters:[chapter,{...chapter,number:'3'}]},'Marathi')).toBe('A · I 2 संख्या · I 3 संख्या');
});
it('freezes completed sources and blocks insufficient independent coverage',()=>{
  const scope={id:'q',year:2026,standard:'5',start:Date.parse('2026-06-14'),subjects:['a','b'],revision:'1'};
  const now=scope.start-1000;
  const history=['a','b','c'].map(id=>({id,testSetId:id,standard:'5',subjectId:id,subject:id,chapters:[chapter],originalDate:'2026-06-07',completedAt:now-1,status:id==='c'?'CANCELLED':'COMPLETED',published:true,approval:'APPROVED',revision:'1',questionIds:['old']}));
  const bank=Array.from({length:25},(_,i)=>({id:String(i),sourceId:i<13?'a':'b',part:'I',chapter:'2',concept:'count',verified:true,equivalent:true,independent:true,text:{en:'e'+i,mr:'m'+i},options:{en:['a','b','c','d'],mr:['1','2','3','4']},correctAnswer:{en:'a',mr:'1'}}));
  expect(JSON.parse(freezeMixed(scope,history,bank,now)).references).toHaveLength(2);
  const quota={subjectId:'a',part:'I',number:'2',count:13};
  const approved=JSON.parse(freezeMixed({...scope,chapters:[quota]},history,bank,now));
  expect(approved.mapping).toHaveLength(25);
  expect(approved.mapping[0].sourceId).toBe('a');
  expect(()=>freezeMixed({...scope,chapters:[{...quota,count:12}]},history,bank,now)).toThrow('Chapter quotas');
  expect(()=>freezeMixed(scope,history,bank,now,[{...bank[0],id:'regular'}])).toThrow('found 12');
  bank[0].id='old';
  expect(()=>freezeMixed(scope,history,bank,now)).toThrow('a needs 13 verified questions, found 12');
  bank[0].id='0';
  history[1].completedAt=now+1;
  expect(()=>freezeMixed(scope,history,bank,now)).toThrow('Missing completed mock for b');
});
it('isolates annual rankings and rejects unapproved or duplicate input',()=>{
  const rules={year:2026,standard:5,revision:'r',approved:true,minParticipation:2,qualifyingPercent:50,mockWeight:60,quizWeight:40,top:1,tie:'shared' as const};
  const row={year:2026,standard:5,eventId:'a',studentId:'s',kind:'mock' as const,subject:'math',score:25,finalized:true,eligible:true};
  const rows=[row,{...row,year:2025},{...row,standard:6},{...row,kind:'quiz' as const,score:10}];
  expect(annualPreview(rules,rows)).toMatchObject({champions:[{percent:76,participation:2}],rewardsEnabled:false});
  expect(annualPreview({...rules,champion:'single_first'},[...rows,...rows.map(r=>({...r,studentId:'t'}))]))
    .toMatchObject({requiresDecision:true,champions:[],published:false,rewardsEnabled:false});
  expect(()=>annualPreview({...rules,approved:false},rows)).toThrow();
  expect(()=>annualPreview(rules,[row,row])).toThrow();
});
it('requires academic permission',()=>{
  const role=permissionForAdminPath('/api/admin/schedules/inventory');
  expect(role).toBe('academic');
  expect(adminPermissions('Academic Admin','Active',false)).toContain(role);
  expect(adminPermissions('Academic Admin','Disabled',false)).not.toContain(role);
});

it('reserves existing Sunday sessions and excludes archived profiles from impact counts',()=>{
  const base={kind:'mock' as const,board:'SSC',subject:'Math',standard:'5',duration:20};
  const events=[{...base,id:'new',dateTime:'2026-06-02T05:30:00Z'},
    {...base,id:'keep',dateTime:'2026-06-07T05:30:00Z'},
    {...base,id:'quiz',kind:'quiz' as const,dateTime:'2026-06-14T05:30:00Z'}];
  const rows=inventory(2026,[],events,new Set(['quiz/quiz']),Date.parse('2026-06-01'),
    [{...base,subjects:['Math']},{...base,archived:true}]).manifest;
  expect(rows[0]).toMatchObject({potentialStudentCount:1,proposal:{date:'2026-06-21'}});
  expect(rows[1].proposal?.date).toBe('2026-06-07');
  expect(rows[2].status).toBe('PRESERVE');
});
it('maps exactly 500 unique approved pairs in order and rejects duplicate stems and keys',()=>{
  const sets=Array.from({length:20},(_,i)=>({id:'s'+i,name:'set '+i,subject:'Math',board:'SSC' as const,
    standard:'5',approval:'APPROVED',setNumber:String(i+1),accessCategory:'FREE' as const,chapters:[chapter],
    questions:Array.from({length:25},(_,j)=>({id:i+'-'+j,text:{en:'e'+i+'-'+j,mr:'m'+i+'-'+j},
      options:{en:['a','b','c','d'],mr:['1','2','3','4']},correctAnswer:{en:'a',mr:'1'}}))}));
  expect(reviewChapters(sets[0],'1',[chapter])).toEqual({setNumber:'1',chapters:[chapter]});
  expect(()=>reviewChapters(sets[0],'1',[chapter,chapter])).toThrow('Repeated chapter');
  expect(()=>reviewChapters(sets[0],'1',[{...chapter,mr:''}])).toThrow('Complete every chapter');
  const rows=annualMockRows(2026,sets);
  expect(rows[19]).toMatchObject({test_set_id:'s19',date:'2027-03-21',time:'11:00',duration_minutes:'20'});
  expect(()=>annualMockRows(2026,sets.slice(1))).toThrow();
  sets[0].questions[0].correctAnswer.mr='2';
  expect(()=>reviewChapters(sets[0],'1',[chapter])).toThrow('25 valid');
  expect(()=>annualMockRows(2026,sets)).toThrow();
  sets[0].questions[0].correctAnswer.mr='1';
  sets[0].questions[0].text.en=sets[1].questions[2].text.en;
  expect(()=>annualMockRows(2026,sets)).toThrow();
});

it('reuses server deadlines, rejects stale answers and finalizes once at expiry',()=>{
  const keys=Array.from({length:25},(_,i)=>({id:String(i),correctIndex:1,optionCount:4}));
  const start=1000,end=start+3600000;
  const {state}=transition(keys,undefined,{action:'start'},start,start,end);
  expect(transition(keys,state,{action:'start'},start+1000,start,end).state).toBe(state);
  const answer={action:'answer' as const,id:'0',index:1,revision:0};
  const saved=transition(keys,state,answer,start+500,start,end).state;
  expect(()=>transition(keys,saved,answer,start+999,start,end)).toThrow('Stale');
  const closed=transition(keys,saved,{...answer,id:'1',revision:1},state.deadline,start,end);
  expect(closed).toMatchObject({state:{status:'FINALIZED'},result:{score:1,unanswered:24,redeemable:false}});
  expect(()=>transition(keys,closed.state,{action:'finish'},end,start,end)).toThrow();
  expect(()=>transition(keys,undefined,{action:'start'},end-1199999,start,end)).toThrow();
});

it('preserves production-shaped legacy active and historical assessments with missing chapter metadata',()=>{
  const bank={id:'legacy-set',name:'Legacy Math',standard:'5',subject:'Math',board:'SSC',questions:[
    {id:'legacy-q',text:{mr:'प्रश्न',en:''},options:{mr:['1','2','3','4'],en:[]},correctAnswer:{mr:'1',en:''}}
  ]} as unknown as Parameters<typeof inventory>[1][number];
  const base={kind:'mock' as const,standard:'5',subject:'Math',board:'SSC',testSetId:bank.id,duration:30,dateTime:'2026-12-20T05:30:00Z'};
  const events=[{...base,id:'active',activeAttempts:1},{...base,id:'history',dateTime:'2026-06-07T05:30:00Z'},{...base,id:'future'}];
  const before=JSON.stringify({bank,events});
  const result=inventory(2026,[bank],events,new Set(),Date.parse('2026-12-15T00:00:00Z'));
  expect(chapterTitle({testSetName:bank.name},'Marathi')).toBe(bank.name);
  expect(result.registry[0]).toMatchObject({id:bank.id,questionIds:['legacy-q'],chapters:[],invalidPairs:[1]});
  expect(result.manifest.filter(x=>x.status==='PRESERVE')).toHaveLength(2);
  expect(result.manifest.filter(x=>x.status==='BLOCKED')).toHaveLength(1);
  expect(JSON.stringify({bank,events})).toBe(before);
});
