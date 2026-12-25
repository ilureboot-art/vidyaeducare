import {sha,type ReviewedBank} from './academic-batch-import';
import {validPair} from './academic-v122';
import {sharedSubjectId} from './shared-mock-scope';

const hex=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
/** Reconstruct the exact reviewed importer body, never infer a revision. */
export function exactSharedReviewedBank(bank:unknown):bank is ReviewedBank&{academicRevision:string;sourceDigest:string}{
 if(!bank||typeof bank!=='object')return false;
 const b=bank as ReviewedBank&{academicRevision?:string;sourceDigest?:string};
 if(b.board!=='SSC'||!['4th','5th'].includes(String(b.standard))||!sharedSubjectId(b.subject)||b.medium!=='Marathi'||
    b.accessCategory!=='PAID'||b.approval!=='APPROVED'||typeof b.academicRevision!=='string'||!b.academicRevision||
    typeof b.sourceDigest!=='string'||b.id!=='ACAD_'+b.sourceDigest||!hex.test(b.sourceCommit)||!hex.test(b.reviewRef)||
    !Array.isArray(b.chapters)||!b.chapters.length||!Array.isArray(b.questions)||b.questions.length!==25||
    b.questions.some(q=>!validPair(q))||new Set(b.questions.map(q=>q.id)).size!==25)return false;
 const body={board:b.board,standard:b.standard,subject:b.subject,name:b.name,medium:b.medium,accessCategory:b.accessCategory,
   setNumber:b.setNumber,chapters:b.chapters,questions:b.questions,sourceCommit:b.sourceCommit,reviewRef:b.reviewRef};
 return sha(body)===b.sourceDigest;
}
export function exactSharedAudit(b:{id:string;sourceDigest:string;sourceCommit:string;reviewRef:string;questions:{id:string}[]},audit:unknown){
 if(!audit||typeof audit!=='object')return false;
 const a=audit as Record<string,unknown>;
 return a.action==='academic_set_approval'&&a.entityId===b.id&&a.sourceDigest===b.sourceDigest&&
   a.sourceCommit===b.sourceCommit&&a.reviewRef===b.reviewRef&&Array.isArray(a.questionIds)&&
   JSON.stringify(a.questionIds)===JSON.stringify(b.questions.map(q=>q.id));
}
