export type MockQuestion = {id:string;text:{en:string;mr:string};options:{en:string[];mr:string[]};correctAnswer:{en:string;mr:string}};
export function publicQuestions(questions:readonly MockQuestion[]){
 return questions.map(q=>({id:q.id,text:{en:q.text.en,mr:q.text.mr},options:{en:[...q.options.en],mr:[...q.options.mr]}}));
}
export function scoreMock(questions:readonly MockQuestion[],answers:Readonly<Record<string,number>>,language:'en'|'mr'){
 if(!questions.length||new Set(questions.map(q=>q.id)).size!==questions.length)throw new Error('Invalid inventory');
 let rawScore=0;
 for(const q of questions){
  const options=q.options[language],key=q.correctAnswer[language];
  const index=options.indexOf(key);
  if(!key||index<0||options.lastIndexOf(key)!==index)throw new Error('Invalid answer key');
  const selected=Object.prototype.hasOwnProperty.call(answers,q.id)?answers[q.id]:undefined;
  if(selected!==undefined&&(!Number.isInteger(selected)||selected<0||selected>=options.length))throw new Error('Invalid selection');
  if(selected===index)rawScore++;
 }
 return {rawScore,totalQuestions:questions.length,score:100*rawScore/questions.length,rankingEligible:false,perTestCashPrizeEligible:false,monthlyCashPrizeEligible:false};
}
