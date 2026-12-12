import { NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const scheduled = await adminDb.collection('quizClashTournaments').where('status', '==', 'scheduled').get();
    const tournaments = scheduled.docs.flatMap(doc => {
      const data = doc.data();
      if (data.type !== 'Practice' || (data.entryFee??0)!==0 || data.scoringVersion !== 2 || Date.parse(data.endTime) <= Date.now()) return [];
      const { title, board, standard, startTime, endTime, type, entryFee, questionCount, participantCount, status, prizePool } = data;
      return [{ id: doc.id, title, board, standard, startTime, endTime, type, entryFee, questionCount, participantCount, status, cashSettlementEnabled:false, scoringVersion: 2, registeredUsers: [] }];
    });
    return NextResponse.json({ tournaments }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Unable to load QuizClash tournaments.' }, { status: 500 });
  }
}
