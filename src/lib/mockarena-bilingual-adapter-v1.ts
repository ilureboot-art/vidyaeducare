import {prepareAcademicEvidence} from './bilingual-academic-verification-v1';
import {resolveContentLanguage,type LanguageBank,type ApprovedLanguageMapping} from './unified-bilingual-academic-v1';
export function prepareMockArenaBilingualDraft(scopeId:string,banks:readonly LanguageBank[],source:Parameters<typeof prepareAcademicEvidence>[4]){
 return prepareAcademicEvidence('MockArena',scopeId,banks,25,source);
}
export function selectMockArenaDraftQuestions(draft:ReturnType<typeof prepareMockArenaBilingualDraft>,medium:unknown,mapping?:ApprovedLanguageMapping){
 if(draft.product!=='MockArena'||draft.status!=='DRAFT')throw Error('Invalid draft');
 const language=resolveContentLanguage(medium,'MockArena',draft.scopeId,mapping);
 const bank=draft.banks.find(b=>b.language===language);
 if(!bank||bank.questions.length!==25)throw Error('Missing language bank');
 return {language,revision:draft.revision,questions:bank.questions.map(q=>({...q,options:[...q.options]})),publicationAllowed:false as const};
}
