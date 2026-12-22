import {describe,it,expect} from 'vitest';
import {publicQuestions,scoreMock} from './mock-runtime-security';
const q={id:'q1',text:{en:'Question',mr:'प्रश्न'},options:{en:['A','B','C','D'],mr:['अ','ब','क','ड']},correctAnswer:{en:'B',mr:'ब'}};
describe('mock runtime security primitives',()=>{
 it('projects questions without answer keys',()=>{expect(publicQuestions([q])).toEqual([{id:q.id,text:q.text,options:q.options}]);});
 it('scores selected indices using server keys in both languages',()=>{expect(scoreMock([q],{q1:1},'en').rawScore).toBe(1);expect(scoreMock([q],{q1:1},'mr').rawScore).toBe(1);});
 it('scores unanswered and incorrect answers zero',()=>{expect(scoreMock([q],{},'en').score).toBe(0);expect(scoreMock([q],{q1:0},'en').score).toBe(0);});
 it('rejects manipulated indices and duplicate question identifiers',()=>{expect(()=>scoreMock([q],{q1:100},'en')).toThrow();expect(()=>scoreMock([q,q],{},'en')).toThrow();});
 it('rejects ambiguous answer keys',()=>{expect(()=>scoreMock([{...q,options:{...q.options,en:['B','B']}}],{},'en')).toThrow();});
 it('keeps financial eligibility disabled even for perfect scores',()=>{expect(scoreMock([q],{q1:1},'en')).toMatchObject({score:100,rankingEligible:false,perTestCashPrizeEligible:false,monthlyCashPrizeEligible:false});});
});
