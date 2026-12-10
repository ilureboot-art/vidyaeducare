import {prepareAcademicEvidence,verifyIndependentAcademicReview} from './bilingual-academic-verification-v1';
import {resolveContentLanguage,normalizeMedium,type LanguageBank,type ApprovedLanguageMapping} from './unified-bilingual-academic-v1';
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

/** Internal evidence validator; callers must load trusted server-side records. */
export function selectMockArenaPublishedQuestions(
 publication:{product:string;scopeId:string;status:string;revision:string;importedBy:string;banks:readonly LanguageBank[]},
 expected:{scopeId:string;revision:string;mappingRevision?:string},
 source:Parameters<typeof prepareAcademicEvidence>[4],
 review:Parameters<typeof verifyIndependentAcademicReview>[2],
 medium:unknown,mapping?:ApprovedLanguageMapping
){
 if(publication.product!=='MockArena'||publication.status!=='PUBLISHED'||publication.scopeId!==expected.scopeId||publication.revision!==expected.revision)throw Error('Published assessment evidence required');
 const evidence=prepareMockArenaBilingualDraft(expected.scopeId,publication.banks,source);
 if(evidence.revision!==expected.revision)throw Error('Published question revision mismatch');
 verifyIndependentAcademicReview(evidence.revision,publication.importedBy,review);
 const semi=normalizeMedium(medium)==='SEMI_ENGLISH';
 if(semi&&(!mapping||mapping.revision!==expected.mappingRevision))throw Error('Language mapping revision mismatch');
 const selected=selectMockArenaDraftQuestions(evidence,medium,mapping);
 return {language:selected.language,revision:evidence.revision,questions:selected.questions,languageMappingRevision:semi?mapping!.revision:null};
}
