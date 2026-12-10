export type AcademicMeritResult = {
 studentId:string; eventId:string; standard:number; score:number; max:number;
 durationMs:number; finalized:boolean; valid:boolean; verifiedPaid:boolean; access:'FREE'|'PAID';
};
export function academicMeritPreview(result:AcademicMeritResult) {
 if(!result.studentId.trim()||!result.eventId.trim()||!Number.isInteger(result.standard)||result.standard<4||result.standard>10||
 result.max!==25||!Number.isInteger(result.score)||result.score<0||result.score>25||
 !Number.isInteger(result.durationMs)||result.durationMs<0||result.durationMs>900000) throw Error('Invalid academic result');
 const eligible=result.finalized&&result.valid&&result.verifiedPaid&&result.access==='PAID'&&result.score>20;
 return {studentId:result.studentId,eventId:result.eventId,eligible,percentage:result.score*4,
 recognitionType:eligible?'ACADEMIC_MERIT_CANDIDATE':'NONE',
 monetaryValuePaise:0,redeemable:false,certificateIssued:false} as const;
}
