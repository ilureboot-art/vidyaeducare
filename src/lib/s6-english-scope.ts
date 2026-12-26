/** The Jan 3, 2027 Grade 6 English release is intentionally isolated from the
 * existing shared S4/5 and legacy mock admission. Textbooks are independent.
 * These are content pins, not academic approval. No question text is embedded.
 */
export const S6_SCOPE='SSC_S6_ENGLISH_20270103';
export const S6_START='2027-01-03T05:30:00.000Z';
export const S6_CLOSE='2027-01-03T05:55:00.000Z';
export const S6_SOURCE='b42d2c454580ac407ccede2420293375c6de954b';
export const S6_VARIANTS=[
 {code:'MEB6',medium:'Marathi',supportedMediums:['Marathi','Semi-English'],digest:'b92beb25390e968d2dbe4a250baafc12863de7911b3efc3964b355e42c240ec1',mappingDigest:'6d2bb44972e6cf6228a0d88dd10fc254edc0a9466efb33939def2428e9648bc7',
  chapters:[{number:'3.1',part:'MEB6',en:'Time',mr:'Time'},{number:'3.2',part:'MEB6',en:'The Magic Herb',mr:'The Magic Herb'},{number:'3.3',part:'MEB6',en:'Eco-friendly Celebrations',mr:'Eco-friendly Celebrations'}]},
 {code:'EB6',medium:'English',supportedMediums:['English'],digest:'4d787fe09c56d4e052c23c2e754a4d72d42508c805a8d51650e19789b166999f',mappingDigest:'c839f22c0705a90a73bc0939593be2b3eb689583bb294e3dbacd50a43f25c1a3',
  chapters:[{number:'3.1',part:'EB6',en:'It Can Be Done',mr:'It Can Be Done'},{number:'3.2',part:'EB6',en:'Seven Sisters',mr:'Seven Sisters'},{number:'3.3',part:'EB6',en:'Stone Soup',mr:'Stone Soup'}]},
] as const;
export type S6Variant=typeof S6_VARIANTS[number];
export const s6TestId=(v:S6Variant)=>'mock_s6_english_20270103_'+v.code;
export const s6BankId=(v:S6Variant)=>'ACAD_'+v.digest;
export const s6Revision=(v:S6Variant)=>'s6_english_20270103_'+v.digest;
export type S6Fields={id?:unknown;sharedAcademicScope?:unknown;supportedMediums?:unknown;medium?:unknown;board?:unknown;standard?:unknown;subject?:unknown;subjectId?:unknown;testSetId?:unknown;revision?:unknown;dateTime?:unknown;closesAt?:unknown;duration?:unknown;v122?:unknown;published?:unknown;approval?:unknown;accessCategory?:unknown;status?:unknown;cancelled?:unknown;chapters?:unknown};
export function isS6Scope(t:S6Fields){
 return t.sharedAcademicScope===S6_SCOPE || S6_VARIANTS.some(v=>t.id===s6TestId(v)||t.testSetId===s6BankId(v)||t.revision===s6Revision(v));
}
export function s6ScopeVariant(t:S6Fields){
 if(t.sharedAcademicScope!==S6_SCOPE||t.board!=='SSC'||t.standard!=='6th'||t.subject!=='English'||t.subjectId!=='english'||
  t.dateTime!==S6_START||t.closesAt!==S6_CLOSE||t.duration!==20||t.v122!==true||t.published!==true||
  t.approval!=='APPROVED'||t.accessCategory!=='FREE'||t.status==='CANCELLED'||t.cancelled===true)return undefined;
 return S6_VARIANTS.find(v=>t.id===s6TestId(v)&&t.medium===v.medium&&t.testSetId===s6BankId(v)&&t.revision===s6Revision(v)&&
  Array.isArray(t.supportedMediums)&&t.supportedMediums.length===v.supportedMediums.length&&
  v.supportedMediums.every(m=>(t.supportedMediums as unknown[]).includes(m)));
}
export function s6MediumAllowed(t:S6Fields,language:unknown){
 return !!s6ScopeVariant(t)?.supportedMediums.some(m=>m===language);
}
