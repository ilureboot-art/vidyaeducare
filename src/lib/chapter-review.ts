import { validPair, type Chapter } from './academic-v122';
import type { TestSet } from './question-bank';

export function reviewChapters(set:TestSet,setNumber:unknown,chapters:unknown){
  if(typeof setNumber!=='string'||!setNumber.trim()||setNumber.length>60) throw Error('Enter the test set number');
  if(!Array.isArray(chapters)||!chapters.length||chapters.length>25) throw Error('Provide 1–25 chapters');
  const seen=new Set<string>();
  const clean=(value:unknown)=>{
    if(typeof value!=='string'||!value.trim()||value.length>300) throw Error('Complete every chapter field');
    return value.trim();
  };
  const approved:Chapter[]=chapters.map(row=>{
    const part=clean(row?.part),number=clean(row?.number);
    const key=JSON.stringify([part,number]);
    if(seen.has(key)) throw Error('Repeated chapter '+part+' '+number);
    seen.add(key);
    if(!Array.isArray(row.concepts)||!row.concepts.length||row.concepts.length>100) throw Error('Enter covered concepts');
    return {part,number,en:clean(row.en),mr:clean(row.mr),concepts:[...new Set<string>(row.concepts.map(clean))]};
  });
  if(!set.standard||!set.subject||!set.board||!set.name||!Array.isArray(set.questions)||set.questions.length!==25||
    set.questions.some(q=>!validPair(q))||new Set(set.questions.map(q=>q.id)).size!==25)
    throw Error('Review requires set identity and 25 valid bilingual questions with unique IDs');
  return {setNumber:setNumber.trim(),chapters:approved};
}
