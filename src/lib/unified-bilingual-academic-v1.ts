export const CONTENT_LANGUAGES=['MR','EN'] as const;
export type ContentLanguage=typeof CONTENT_LANGUAGES[number];
export type AcademicMedium='MARATHI'|'ENGLISH'|'SEMI_ENGLISH';
export type AcademicProduct='MockArena'|'QuizClash';
export function normalizeMedium(value:unknown):AcademicMedium{
 switch(value){case 'Marathi':case 'MARATHI':return 'MARATHI';case 'English':case 'ENGLISH':return 'ENGLISH';case 'Semi-English':case 'SEMI_ENGLISH':return 'SEMI_ENGLISH';default:throw Error('Unsupported academic medium');}
}
export type ApprovedLanguageMapping={product:AcademicProduct;scopeId:string;language:ContentLanguage;approved:true;revision:string};
export function resolveContentLanguage(medium:unknown,product:AcademicProduct,scopeId:string,mapping?:ApprovedLanguageMapping):ContentLanguage{
 if(!scopeId.trim()||!['MockArena','QuizClash'].includes(product))throw Error('Invalid academic scope');
 const m=normalizeMedium(medium);
 if(m==='MARATHI')return 'MR';
 if(m==='ENGLISH')return 'EN';
 if(!mapping||mapping.approved!==true||mapping.product!==product||mapping.scopeId!==scopeId||!CONTENT_LANGUAGES.includes(mapping.language)||!/^[a-f0-9]{64}$/.test(mapping.revision))throw Error('Approved Semi-English language mapping required');
 return mapping.language;
}
export type BilingualQuestion={id:string;familyId:string;prompt:string;options:readonly string[];correctIndex:number;sourceRef:string};
export type LanguageBank={language:ContentLanguage;questions:readonly BilingualQuestion[]};
export function validateBilingualBanks(banks:readonly LanguageBank[],expectedCount:number){
 if(!Number.isSafeInteger(expectedCount)||expectedCount<1||banks.length!==2||new Set(banks.map(b=>b.language)).size!==2||banks.some(b=>!CONTENT_LANGUAGES.includes(b.language)))throw Error('Exactly two language banks required');
 const ids=new Set<string>();
 const normalized=CONTENT_LANGUAGES.map(language=>{
 const bank=banks.find(b=>b.language===language)!;
 if(bank.questions.length!==expectedCount)throw Error('Question count mismatch');
 const families=new Set<string>();
 const questions=bank.questions.map(q=>{
 if(![q.id,q.familyId,q.prompt,q.sourceRef].every(s=>typeof s==='string'&&s.trim())||ids.has(q.id)||families.has(q.familyId)||q.options.length!==4||q.options.some(o=>typeof o!=='string'||!o.trim())||new Set(q.options.map(o=>o.trim())).size!==4||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>=4)throw Error('Invalid question evidence');
 ids.add(q.id);families.add(q.familyId);
 return {...q,options:[...q.options]};
 }).sort((a,b)=>a.familyId<b.familyId?-1:a.familyId>b.familyId?1:0);
 return {language,questions};
 });
 if(normalized[0].questions.some((q,i)=>q.familyId!==normalized[1].questions[i].familyId))throw Error('Bilingual family mismatch');
 return {banks:normalized,questionCount:expectedCount,equivalenceApproved:false as const};
}
