import {academicMeritPreview,type AcademicMeritResult} from './mockarena-recognition-v12';
export const ACHIEVEMENT_POLICY_VERSION='V12.1';
const badges=['BRONZE','BRONZE','SILVER','GOLD','PLATINUM'] as const;
export function achievementPreview(result:AcademicMeritResult){
 const merit=academicMeritPreview(result);
 return {...merit,policyVersion:ACHIEVEMENT_POLICY_VERSION,
 recognitionKey:JSON.stringify([result.studentId,result.eventId]),
 xp:merit.eligible?(result.score-20)*10:0,
 badge:merit.eligible?badges[result.score-21]:null,
 perfectScoreCertificateCandidate:merit.eligible&&result.score===25};
}
export function testMeritCertificateCandidate(result:AcademicMeritResult,finalRank:number){
 if(!Number.isSafeInteger(finalRank)||finalRank<1)throw Error('Invalid final rank');
 return academicMeritPreview(result).eligible&&finalRank<=5;
}
