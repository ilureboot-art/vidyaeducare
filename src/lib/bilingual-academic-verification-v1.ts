import {createHash} from 'node:crypto';
import {validateBilingualBanks,type LanguageBank,type AcademicProduct} from './unified-bilingual-academic-v1';
export function prepareAcademicEvidence(product:AcademicProduct,scopeId:string,banks:readonly LanguageBank[],count:number,source:{sha256:string;status:string;references:readonly string[]}){
 if(!['MockArena','QuizClash'].includes(product)||!scopeId.trim()||source.status!=='VERIFIED'||!/^[a-f0-9]{64}$/.test(source.sha256)||!Array.isArray(source.references))throw Error('Verified source required');
 const validated=validateBilingualBanks(banks,count);
 const canonical=validated.banks.map(b=>({language:b.language,questions:b.questions.map(q=>({id:q.id,familyId:q.familyId,prompt:q.prompt,options:q.options,correctIndex:q.correctIndex,sourceRef:q.sourceRef}))}));
 if(canonical.some(b=>b.questions.some(q=>!source.references.includes(q.sourceRef))))throw Error('Unverified source reference');
 const revision=createHash('sha256').update(JSON.stringify([product,scopeId,source.sha256,canonical])).digest('hex');
 return {product,scopeId,sourceRevision:source.sha256,banks:canonical,revision,status:'DRAFT' as const};
}
export function verifyIndependentAcademicReview(revision:string,importedBy:string,review:{revision:string;reviewedBy:string;accuracyVerified:boolean;equivalenceVerified:boolean;reason:string}){
 if(!/^[a-f0-9]{64}$/.test(revision)||review.revision!==revision||!importedBy.trim()||!review.reviewedBy.trim()||review.reviewedBy===importedBy||review.accuracyVerified!==true||review.equivalenceVerified!==true||!review.reason.trim())throw Error('Independent academic review required');
 return {revision,reviewedBy:review.reviewedBy,reason:review.reason.trim(),accuracyVerified:true,equivalenceVerified:true};
}
