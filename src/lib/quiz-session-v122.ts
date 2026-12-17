import {startQuiz,saveQuizAnswer,finalizeQuiz,type QuizState,type QuizQuestion} from './quizclash-assessment-v12';

export type SessionAction={action:'start'|'status'|'answer'|'finish';revision?:number;id?:string;index?:number};
export function transition(keys:QuizQuestion[],state:QuizState|undefined,command:SessionAction,now:number,start:number,end:number){
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end-start<1200000)
    throw Error('Invalid competition window');
  if(!state){
    if(command.action!=='start') throw Error('Attempt not started');
    return {state:startQuiz(keys,now,start,end,1200000)};
  }
  if(state.status!=='ACTIVE'||state.deadline!==state.startedAt+1200000||state.deadline>end||
     state.startedAt<start||now<state.startedAt) throw Error('Invalid attempt state');
  if(now>=state.deadline) return finalizeQuiz(keys,state,now);
  if(command.action==='status'||command.action==='start') return {state};
  if(command.revision!==state.revision) throw Error('Stale answer revision');
  if(command.action==='finish') return finalizeQuiz(keys,state,now);
  if(command.action!=='answer'||typeof command.id!=='string'||typeof command.index!=='number')
    throw Error('Invalid answer');
  return {state:saveQuizAnswer(keys,state,now,state.revision,command.id,command.index)};
}
