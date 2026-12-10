import type {Firestore} from 'firebase-admin/firestore';
import {recognitionEventKey} from './recognition-certificate-v12';
import {achievementPreview} from './mockarena-achievements-v12';
import type {AcademicMeritResult} from './mockarena-recognition-v12';
// Internal server primitive: caller must load and authorize authoritative finalized result.
export async function persistVerifiedRecognition(db:Firestore,result:AcademicMeritResult){
 const preview=achievementPreview(result);
 if(!preview.eligible)return {status:'INELIGIBLE' as const};
 const id=recognitionEventKey(result.studentId,result.eventId);
 const ref=db.collection('academicRecognitionV12').doc(id);
 return db.runTransaction(async tx=>{
 const existing=await tx.get(ref);
 if(existing.exists){
 const data=existing.data();
 if(data?.studentId!==result.studentId||data?.eventId!==result.eventId||data?.xp!==preview.xp||data?.badge!==preview.badge||data?.score!==result.score||data?.standard!==result.standard)throw Error('Recognition conflict requires review');
 return {status:'ALREADY_RECORDED' as const,id};
 }
 tx.create(ref,{...preview,standard:result.standard,score:result.score,createdAt:new Date().toISOString()});
 return {status:'RECORDED' as const,id};
 });
}
