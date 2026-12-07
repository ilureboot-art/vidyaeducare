import { NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [history, schedule] = await Promise.all([
      adminDb.collection('leaderboard').get(), adminDb.collection('scheduledTests').select().get(),
    ]);
    const publicTestIds = new Set(schedule.docs.map(doc => doc.id));
    const aliases = new Map<string, string>();
    const entries = history.docs.flatMap((doc, index) => {
      const record = doc.data();
      const [fallbackStudent, fallbackTest] = doc.id.split('-');
      const student = record.studentId || fallbackStudent;
      const testId = record.testId || fallbackTest;
      if (typeof student !== 'string' || typeof testId !== 'string' || !publicTestIds.has(testId)) return [];
      if (!aliases.has(student)) aliases.set(student, String(aliases.size + 1));
      const participant = aliases.get(student)!;
      const score = Number.isFinite(record.score) ? record.score : 0;
      const totalQuestions = record.totalQuestions > 0 ? Number(record.totalQuestions) : 30;
      const timestamp = record.createdAt || record.date;
      return [{
        id: String(index + 1), studentId: participant, testId,
        name: 'Participant ' + participant, avatar: 'P',
        score, totalQuestions, accuracy: Number.isFinite(record.accuracy) ? record.accuracy : score / totalQuestions * 100,
        time: typeof record.time === 'string' && /^\d{2,}:\d{2}$/.test(record.time) ? record.time : '00:00',
        createdAt: typeof timestamp === 'string' && Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toISOString() : '',
        accessType: 'LEGACY_REVIEW_REQUIRED', rankingEligible: record.rankingEligible === true,
        monthlyCashPrizeEligible: record.monthlyCashPrizeEligible === true,
      }];
    });
    return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch {
    return NextResponse.json({ error: 'Historical standings unavailable.' }, { status: 503 });
  }
}
