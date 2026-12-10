import {prepareQuestionReview,type Variant} from './quizclash-question-review-v12';
export function prepareCorrectedKey(original:{year:number;eventId:string;sourceRevision:string;revision:string;variants:Variant[]},corrected:Variant[]){
 const before=prepareQuestionReview(original.year,original.eventId,original.sourceRevision,original.variants);
 if(before.revision!==original.revision)throw Error('Original revision mismatch');
 const after=prepareQuestionReview(original.year,original.eventId,original.sourceRevision,corrected);
 const changed=new Set<string>();
 for(let i=0;i<before.variants.length;i++){
 const a=before.variants[i],b=after.variants[i];
 for(let j=0;j<a.questions.length;j++){
 const x=a.questions[j],y=b.questions[j];
 const {correctIndex:oldIndex,...oldQuestion}=x;
 const {correctIndex:newIndex,...newQuestion}=y;
 if(JSON.stringify(oldQuestion)!==JSON.stringify(newQuestion))throw Error('Question content must remain unchanged');
 if(oldIndex!==newIndex)changed.add(x.familyId);
 }
 }
 if(!changed.size)throw Error('No answer key correction');
 return {originalRevision:before.revision,correctedRevision:after.revision,variants:after.variants,changedFamilies:[...changed].sort(),eventId:original.eventId};
}
