import {validPair} from './academic-v122';
import type {Question} from './question-bank';

export const bilingualColumns=['question_en','question_mr',...Array.from({length:4},(_,i)=>['option'+(i+1)+'_en','option'+(i+1)+'_mr']).flat(),'correct_answer_en','correct_answer_mr'];

export function importPairs(columns:string[],rows:Record<string,string>[],existing:Question[]=[]){
  if(columns.length!==12||bilingualColumns.some(c=>!columns.includes(c))) throw Error('Use the 12-column bilingual template');
  if(!rows.length) throw Error('No question rows');
  const normalize=(s:string)=>s.normalize().trim().replace(/\s+/g,' ').toLowerCase();
  const stems=new Set(existing.flatMap(q=>[normalize(q.text?.en??''),normalize(q.text?.mr??'')]));
  return rows.map((row,index)=>{
    const get=(key:string)=>String(row[key]??'').trim();
    const options=(lang:string)=>[1,2,3,4].map(i=>get('option'+i+'_'+lang));
    const pair={id:'temp-upload-'+index,text:{en:get('question_en'),mr:get('question_mr')},
      options:{en:options('en'),mr:options('mr')},correctAnswer:{en:get('correct_answer_en'),mr:get('correct_answer_mr')}};
    if(!validPair(pair)) throw Error('Row '+(index+2)+' requires four distinct options and matching answer positions');
    for(const value of [pair.text.en,pair.text.mr]){
      const key=normalize(value);
      if(stems.has(key)) throw Error('Row '+(index+2)+' repeats an existing question. Reuse the reviewed original.');
      stems.add(key);
    }
    return pair;
  });
}

export function chapterBatch(rows:Question[],ids:string[],metadata:Array<{
  textbook:string;chapter:string;concept:string;en:string;mr:string;difficulty:string;semanticApproved:boolean
}>){
  if(rows.length!==50||ids.length!==50||metadata.length!==50||new Set(ids).size!==50||
    new Set(metadata.map(m=>m.chapter)).size!==1) throw Error('Expected 50 uniquely identified bilingual pairs in one chapter');
  const bank=rows.map((q,i)=>{
    const m=metadata[i];
    if(!validPair(q)||!ids[i].trim()||![m.textbook,m.chapter,m.concept,m.en,m.mr,m.difficulty].every(s=>s?.trim())||
      m.semanticApproved!==true) throw Error('Incomplete source, explanation or semantic review at pair '+(i+1));
    return {...q,id:ids[i],metadata:m};
  });
  return [bank.slice(0,25),bank.slice(25)];
}
