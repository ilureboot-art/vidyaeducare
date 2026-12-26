import {isS6Scope,s6MediumAllowed} from './s6-english-scope';
/** One canonical bilingual annual assessment for all three SSC mediums.
 * Scope is deliberately limited to the reviewed Std 4/5 paid 2027-28 release.
 * An absent marker keeps existing individual-medium admission unchanged.
 */
export const S45_SHARED_SCOPE='SSC_S45_PAID_2027_28';
export const S45_SHARED_MEDIUMS=['Marathi','English','Semi-English'] as const;
export type SharedMockFields={
  id?:unknown;closesAt?:unknown;duration?:unknown;status?:unknown;cancelled?:unknown;
  sharedAcademicScope?:unknown;supportedMediums?:unknown;medium?:unknown;standard?:unknown;board?:unknown;
  subject?:unknown;subjectId?:unknown;dateTime?:unknown;v122?:unknown;published?:unknown;approval?:unknown;
  accessCategory?:unknown;testSetId?:unknown;revision?:unknown;
};
export function sharedSubjectId(subject:unknown){
  if(subject==='Maths I')return 'math';
  if(subject==='EVS'||subject==='EVS - Nagrik shastra'||subject==='EVS - Nagrik shastra ')return 'evs';
  return null;
}
export function validSharedMockScope(t:SharedMockFields){
 const start=typeof t.dateTime==='string'?Date.parse(t.dateTime):NaN;
 return t.sharedAcademicScope===S45_SHARED_SCOPE&&t.board==='SSC'&&['4th','5th'].includes(String(t.standard))&&
   !!sharedSubjectId(t.subject)&&t.subjectId===sharedSubjectId(t.subject)&&t.medium==='Marathi'&&
   t.v122===true&&t.published===true&&t.approval==='APPROVED'&&t.accessCategory==='PAID'&&
   Array.isArray(t.supportedMediums)&&t.supportedMediums.length===3&&S45_SHARED_MEDIUMS.every(m=>(t.supportedMediums as unknown[]).includes(m))&&
   typeof t.testSetId==='string'&&/^ACAD_[a-f0-9]{64}$/.test(t.testSetId)&&typeof t.revision==='string'&&!!t.revision.trim()&&
   start>=Date.parse('2027-06-01T00:00:00+05:30')&&start<Date.parse('2028-04-01T00:00:00+05:30');
}
export function sharedMockMediumAllowed(t:SharedMockFields,language:unknown){
 return validSharedMockScope(t)&&S45_SHARED_MEDIUMS.some(m=>m===language);
}
export function visibleMockForMedium(t:SharedMockFields,language:unknown){
 return isS6Scope(t)?s6MediumAllowed(t,language):t.sharedAcademicScope!==undefined?sharedMockMediumAllowed(t,language):!t.v122||t.medium===language;
}
