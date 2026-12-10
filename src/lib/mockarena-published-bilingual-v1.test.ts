import {describe,it,expect} from 'vitest';
import {prepareMockArenaBilingualDraft,selectMockArenaPublishedQuestions,selectMockArenaDraftQuestions} from './mockarena-bilingual-adapter-v1';
import type {LanguageBank,ApprovedLanguageMapping} from './unified-bilingual-academic-v1';
function fixture(){
 const banks:LanguageBank[]=(['MR','EN'] as const).map(language=>({language,questions:Array.from({length:25},(_,i)=>({id:language+i,familyId:'f'+i,prompt:language+' question '+i,options:['a','b','c','d'],correctIndex:0,sourceRef:'p1'}))}));
 const source={sha256:'a'.repeat(64),status:'VERIFIED',references:['p1']};
 const draft=prepareMockArenaBilingualDraft('scope',banks,source);
 const publication={...draft,status:'PUBLISHED',importedBy:'author'};
 const expected={scopeId:'scope',revision:draft.revision,mappingRevision:'b'.repeat(64)};
 const review={revision:draft.revision,reviewedBy:'reviewer',accuracyVerified:true,equivalenceVerified:true,reason:'verified'};
 const mapping:ApprovedLanguageMapping={product:'MockArena',scopeId:'scope',language:'MR',approved:true,revision:expected.mappingRevision};
 return {banks,source,draft,publication,expected,review,mapping};
}
describe('published MockArena bilingual evidence',()=>{
 it.each(['Marathi','English'] as const)('selects %s',medium=>{const f=fixture();expect(selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,f.review,medium).language).toBe(medium==='Marathi'?'MR':'EN');});
 it.each(['MR','EN'] as const)('selects approved Semi-English %s',language=>{const f=fixture();expect(selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,f.review,'Semi-English',{...f.mapping,language}).language).toBe(language);});
 it('rejects missing mapping',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,f.review,'Semi-English')).toThrow();});
 it('rejects wrong mapping revision',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,f.review,'Semi-English',{...f.mapping,revision:'c'.repeat(64)})).toThrow();});
 it.each(['DRAFT','REVOKED'])('rejects %s',status=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions({...f.publication,status},f.expected,f.source,f.review,'English')).toThrow();});
 it('rejects wrong product',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions({...f.publication,product:'QuizClash'},f.expected,f.source,f.review,'English')).toThrow();});
 it('rejects wrong scope',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,{...f.expected,scopeId:'other'},f.source,f.review,'English')).toThrow();});
 it('rejects wrong revision',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,{...f.expected,revision:'c'.repeat(64)},f.source,f.review,'English')).toThrow();});
 it.each(['prompt','correctIndex','sourceRef','id','familyId'] as const)('rejects changed %s',field=>{const f=fixture();const banks=f.publication.banks.map((b,i)=>({...b,questions:b.questions.map((q,j)=>i===0&&j===0?{...q,[field]:field==='correctIndex'?1:'changed'}:q)}));expect(()=>selectMockArenaPublishedQuestions({...f.publication,banks},f.expected,f.source,f.review,'English')).toThrow();});
 it('rejects unverified source',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,{...f.source,status:'DRAFT'},f.review,'English')).toThrow();});
 it('rejects self review',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,{...f.review,reviewedBy:'author'},'English')).toThrow();});
 it('rejects missing equivalence',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,{...f.review,equivalenceVerified:false},'English')).toThrow();});
 it('rejects missing accuracy approval',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions(f.publication,f.expected,f.source,{...f.review,accuracyVerified:false},'English')).toThrow();});
 it('rejects short bank',()=>{const f=fixture();expect(()=>selectMockArenaPublishedQuestions({...f.publication,banks:f.publication.banks.map(b=>({...b,questions:b.questions.slice(1)}))},f.expected,f.source,f.review,'English')).toThrow();});
 it('preserves draft gate',()=>{const f=fixture();expect(selectMockArenaDraftQuestions(f.draft,'English').publicationAllowed).toBe(false);});
});
