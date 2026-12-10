export function allocateAnnual(chapters: readonly string[], approvedDoubleIds: readonly string[] = []): string[][] {
  const n = chapters.length;
  if (n < 10 || n > 40 || chapters.some(id => !id.trim()) || new Set(chapters).size !== n) throw Error('Invalid chapter inventory');
  if (n <= 20) {
    const doubles = n === 10 && approvedDoubleIds.length === 0 ? chapters : approvedDoubleIds;
    const selected = new Set(doubles);
    if (selected.size !== doubles.length || selected.size !== 20-n || doubles.some(id=>!chapters.includes(id))) throw Error('Approved double chapter selection required');
    return chapters.flatMap(id=>selected.has(id)?[[id],[id]]:[[id]]);
  }
  if (approvedDoubleIds.length) throw Error('Double chapters not applicable');
  const singles=40-n;
  const slots=chapters.slice(0,singles).map(id=>[id]);
  for(let i=singles;i<n;i+=2) slots.push(chapters.slice(i,i+2));
  return slots;
}
export type AnnualQuestion = {id:string;chapterId:string;medium:string;status:string};
export function validateAnnualDraft(slots:readonly (readonly string[])[], questions:readonly (readonly AnnualQuestion[])[], medium:string) {
  if(slots.length!==20 || questions.length!==20) throw Error('Exactly 20 slots required');
  if(!['MARATHI','ENGLISH','SEMI_ENGLISH'].includes(medium)) throw Error('Invalid medium');
  const seen=new Set<string>();
  questions.forEach((bank,i)=>{
    const chapters=slots[i];
    if(chapters.length<1 || chapters.length>2 || new Set(chapters).size!==chapters.length || chapters.some(id=>!id.trim())) throw Error('Invalid slot scope');
    if(bank.length!==25) throw Error('Exactly 25 questions per slot required');
    for(const q of bank){
      if(!q.id.trim() || seen.has(q.id) || !chapters.includes(q.chapterId) || q.medium!==medium || q.status!=='VERIFIED') throw Error('Invalid or duplicate question');
      seen.add(q.id);
    }
    if(chapters.some(id=>!bank.some(q=>q.chapterId===id))) throw Error('Missing chapter coverage');
  });
  return {slots:20,uniqueQuestions:seen.size,status:'DRAFT_VALIDATED' as const};
}
