import {it,expect} from 'vitest';
import {annualPreview,type Rules,type Result} from './annual-v122';
import {summer,progression,academicOnly,regularWindow,timedService,schoolYear,gkCompetitionLabel,gkRequiresAcademicSubscription,gkAccessLabel} from './season';
import {accessRecord} from './quiz-clash-access-policy';
import {getMockTestAccess} from './mock-test-access';
import {transition} from './quiz-session-v122';

const rules:Rules={approved:true,year:2026,standard:12,minParticipation:1,top:5,revision:'1',qualifyingPercent:50,mockWeight:0,quizWeight:100,tie:'shared'};
const quiz:Result={kind:'quiz',year:2026,standard:12,subject:'Mixed',studentId:'a',eventId:'a',finalized:true,eligible:true,score:20};
it.each([0,20,21,25])('GK score %i cannot affect any annual output',score=>{
 const gk:Result={...quiz,kind:'gk',score,eventId:'summer'};
 expect(annualPreview(rules,[quiz,gk,{...gk,studentId:'b'}])).toEqual(annualPreview(rules,[quiz]));
 expect(annualPreview({...rules,minParticipation:2},[quiz,gk]).champions).toEqual([]);
 expect(annualPreview(rules,[gk]).standings).toEqual([]);
 expect(academicOnly({competitionType:'SUMMER_GK'})).toBe(false);
});
it.each([2026,2027,2028,2029,2030])('every summer Sunday %i including fifth Sundays',year=>{
 const events=summer(year);
 const expected=[];
 for(let d=Date.UTC(year,3,1);d<Date.UTC(year,5,1);d+=86400000)if(!new Date(d).getUTCDay())expected.push(d+19800000);
 for(let i=4;i<=12;i++)expect(events.filter(e=>e.standard===i+'th').map(e=>e.start)).toEqual(expected);
 expect(new Set(events.map(e=>e.id)).size).toBe(events.length);
});
it('full 20 minute GK and finalization',()=>{
 const {latest,start,end}=summer(2027)[0];
 const keys=Array.from({length:25},(_,i)=>({id:'q'+i,optionCount:4,correctIndex:1}));
 const {state}=transition(keys,undefined,{action:'start'},latest,start,end);
 expect(state.deadline).toBe(end);
 expect(()=>transition(keys,undefined,{action:'start'},latest+1,start,end)).toThrow();
 expect(transition(keys,state,{action:'status'},end,start,end).state.status).toBe('FINALIZED');
});
it.each(['Arts','Commerce','Science'])('HSC %s',stream=>{
 expect(progression(10,2026,stream)).toMatchObject({standard:'11th',stream,academicYear:'2027-2028'});
 expect(progression(11,2027,stream)).toMatchObject({standard:'12th',stream});
 expect(progression(12,2028,stream)).toEqual({completed:true});
 expect(()=>progression(10,2026,'')).toThrow();
 expect(()=>progression(13,2026,'')).toThrow();
});
it('timestamp boundary independent of standard and GK participation',()=>{
 const e={status:'ACTIVE',verifiedPaid:true,accessType:'PAID_SUBSCRIPTION',startsAt:new Date(0).toISOString(),expiresAt:new Date(1000).toISOString()} as const;
 for(const academic of [{standard:'10th'},progression(10,2026,'Science')]){
  const student={academic,mockTestEntitlement:e};
  for(const time of [999,1000,1001]){
   expect(accessRecord('id',student,'RESTRICT_ALL',undefined,time).paid).toBe(time<1000);
   for(const accessCategory of ['FREE','PAID'] as const)
    expect(getMockTestAccess(false,{dateTime:e.startsAt,accessCategory},{...e,version:1,productId:'p',purchaseTransactionId:'t'},new Date(time)).hasAccess).toBe(accessCategory==='FREE'||time<1000);
  }
 }
});
it('reserves summer and prevents overlapping approved exceptions',()=>{
 const {start,end}=summer(2027)[0];
 expect(regularWindow(start,end,true)).toBe(false);
 expect(regularWindow(end,end+1200000,false)).toBe(false);
 expect(regularWindow(end,end+1200000,true)).toBe(true);
});
it('paid tool flag cannot override a recorded expiry',()=>{
 expect(timedService(true,1000,1000)).toBe(false);
 expect(timedService(true,'invalid',1000)).toBe(false);
 expect(timedService(false,1001,1000)).toBe(true);
});
it('school year rolls over only at June IST',()=>{
 const boundary=Date.parse('2027-06-01T00:00:00+05:30');
 expect(schoolYear(boundary-1)).toBe('2026-2027');
 expect(schoolYear(boundary)).toBe('2027-2028');
});


it.each([2027,2028])('Grade 4–5 GK modes alternate by month and retain fifth Sunday standby %i',year=>{
 const rows=summer(year);
 for(const standard of ['4th','5th']){
  const grade=rows.filter(r=>r.standard===standard);
  for(const month of [3,4]){
   const monthly=grade.filter(r=>new Date(r.start+19800000).getUTCMonth()===month);
   expect(monthly.slice(0,4).map(r=>r.competitionMode)).toEqual(['GK_MOCK','GK_QUIZCLASH','GK_MOCK','GK_QUIZCLASH']);
   expect(monthly.slice(0,4).every(gkRequiresAcademicSubscription)).toBe(true);
   expect(monthly.slice(4).every(r=>r.competitionMode==='GK_WEEKLY_LEGACY'&&!gkRequiresAcademicSubscription(r))).toBe(true);
   expect(monthly.every(r=>r.duration===20&&r.end-r.start===3600000&&r.latest===r.end-1200000)).toBe(true);
  }
 }
 expect(rows.filter(r=>r.standard==='6th').some(gkRequiresAcademicSubscription)).toBe(false);
});
it('GK labels distinguish the two paid academic-entitlement modes without inventing a separate subscription',()=>{
 expect(gkCompetitionLabel('GK_MOCK')).toBe('GK Mock Test');
 expect(gkCompetitionLabel('GK_QUIZCLASH')).toBe('GK QuizClash');
 expect(gkCompetitionLabel(undefined)).toBe('Summer Special GK');
 expect(gkAccessLabel('PAID')).toContain('active academic MCQ Mock Test subscription (no extra charge)');
 expect(gkAccessLabel('FREE')).toBe('Free access');
 expect(academicOnly({competitionType:'GK_MOCK'})).toBe(false);
 expect(academicOnly({competitionType:'GK_QUIZCLASH'})).toBe(false);
});
