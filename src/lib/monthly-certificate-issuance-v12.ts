import type {Firestore} from 'firebase-admin/firestore';
import {academicMonth,approvedMonthlyRanking} from './monthly-participation-v2';
import {monthlyTopperPreview} from './mockarena-monthly-recognition-v12';
import {registerVerifiedCertificate} from './certificate-persistence-v12';
// Internal server operation: caller must authorize academic administrator.
export async function issueMonthlyTopperCertificate(db:Firestore,month:string,standard:number,expectedRevision:string){
 const scope=academicMonth(month);
 if(!Number.isInteger(standard)||standard<4||standard>10||!/^[a-f0-9]{64}$/.test(expectedRevision))throw Error('Invalid issuance scope');
 if(Date.now()<Date.parse(scope.end)+900000)throw Error('Academic month remains open');
 const ranking=await db.runTransaction(tx=>approvedMonthlyRanking(db,tx,month,undefined,standard),{readOnly:true});
 if(ranking.revision!==expectedRevision)throw Error('Ranking changed; refresh review');
 const group=ranking.standards.find(r=>r.standard===standard);
 if(!group||group.blockers.length||group.unresolvedTie||group.leadingCandidates.length!==1)throw Error('Ranking not ready');
 const preview=monthlyTopperPreview({month,standard,revision:ranking.revision,rosterVerified:true,monthClosed:true,blockers:group.blockers,participants:group.participants});
 if(!preview.winner||preview.winner.studentId!==group.leadingCandidates[0].studentId)throw Error('Recognition evidence mismatch');
 return registerVerifiedCertificate(db,{studentId:preview.winner.studentId,type:'MONTHLY_TOPPER',standard,scopeId:month});
}
