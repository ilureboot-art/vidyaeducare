import {describe,it,expect} from 'vitest';
import {summer} from './season';
import {validateGKBundle,type GKBundle} from './gk-bulk-review';
const now=Date.UTC(2026,11,24);
function fixture():GKBundle{
 const slot=summer(2027).find(s=>s.standard==='4th'&&s.competitionMode==='GK_MOCK')!;
 const questions=Array.from({length:25},(_,i)=>({id:'q'+i,standard:'4th',text:{en:'English '+i,mr:'Marathi '+i},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'},explanation:{en:'why',mr:'why'},source:'source',category:'GK',difficulty:'Easy',semanticId:'concept-'+i}));
 return {schema:'vidya-gk-publish-v1',questions,events:[{year:2027,id:slot.id,competitionMode:slot.competitionMode,accessCategory:'PAID',ids:questions.map(q=>q.id)}]};
}
describe('reviewed GK bundle preflight',()=>{
 it('accepts aligned unique private questions assigned once to future paid GK',()=>expect(validateGKBundle(fixture(),now).questions).toHaveLength(25));
 it('rejects duplicate normalized question stem',()=>{const b=fixture();b.questions[1].text.en='English-0';expect(()=>validateGKBundle(b,now)).toThrow('Duplicate');});
 it('rejects duplicate semantic identity',()=>{const b=fixture();b.questions[1].semanticId='concept 0';expect(()=>validateGKBundle(b,now)).toThrow('Duplicate');});
 it('rejects different answer positions',()=>{const b=fixture();b.questions[1].correctAnswer.mr='२';expect(()=>validateGKBundle(b,now)).toThrow('Invalid question');});
 it('rejects grade mismatch and repeated allocation',()=>{const b=fixture();b.questions[1].standard='5th';expect(()=>validateGKBundle(b,now)).toThrow('mismatched');b.questions[1].standard='4th';b.events[0].ids[1]=b.events[0].ids[0];expect(()=>validateGKBundle(b,now)).toThrow('Duplicate');});
 it('rejects free mode, incorrect competition and past slots',()=>{const b=fixture();b.events[0].accessCategory='FREE';expect(()=>validateGKBundle(b,now)).toThrow('Invalid future');b.events[0].accessCategory='PAID';b.events[0].competitionMode='GK_QUIZCLASH';expect(()=>validateGKBundle(b,now)).toThrow('Invalid future');b.events[0].competitionMode='GK_MOCK';expect(()=>validateGKBundle(b,Date.UTC(2028,0,1))).toThrow('Invalid future');});
});
