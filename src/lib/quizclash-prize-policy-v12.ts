export const QUIZCLASH_PRIZE_SHARES = [35, 25, 20, 12, 8] as const;
export const QUIZCLASH_MAX_CASH_WINNERS = QUIZCLASH_PRIZE_SHARES.length;
export function previewQuizClashPrizes(rows: readonly {studentId:string;rank:number}[], poolPaise:number) {
 if (!Number.isSafeInteger(poolPaise) || poolPaise < 0) throw Error('Invalid prize pool');
 const seen = new Set<string>();
 for (const row of rows) {
  if (!row.studentId || seen.has(row.studentId) || !Number.isSafeInteger(row.rank) || row.rank < 1) throw Error('Invalid ranking');
  seen.add(row.studentId);
 }
 const candidates = rows.filter(r=>r.rank<=QUIZCLASH_MAX_CASH_WINNERS).sort((a,b)=>a.rank-b.rank);
 if(candidates.length>QUIZCLASH_MAX_CASH_WINNERS || candidates.some((r,i)=>r.rank!==i+1)) return {status:'TIE_REVIEW_REQUIRED' as const, awards:[], unallocatedPaise:poolPaise, cashSettlementEnabled:false as const};
 const awards = candidates.map(r=>({studentId:r.studentId,rank:r.rank,share:QUIZCLASH_PRIZE_SHARES[r.rank-1],amountPaise:Number(BigInt(poolPaise)*BigInt(QUIZCLASH_PRIZE_SHARES[r.rank-1])/BigInt(100))}));
 return {status:'PREVIEW' as const,awards,unallocatedPaise:poolPaise-awards.reduce((s,a)=>s+a.amountPaise,0),cashSettlementEnabled:false as const};
}
