import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validateQuestionSet, TestEngineError } from '@/lib/server-test-engine';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const input = await request.text();
    if (Buffer.byteLength(input) > 350_000) throw new TestEngineError('Question set is too large.', 413);
    const { title, startTime, endTime, type, entryFee, board, standard, questions: source } = JSON.parse(input);
    const start = Date.parse(startTime);
    const end = Date.parse(endTime);
    if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
        !['SSC', 'CBSE', 'ICSE'].includes(board) || !/^(?:[1-9]|1[0-2])(?:st|nd|rd|th)$/.test(standard) ||
        !['Practice', 'Pro'].includes(type) || !Number.isFinite(start) || !Number.isFinite(end) ||
        start <= Date.now() || end <= start || end - start > 86_400_000 ||
        typeof entryFee !== 'number' || !Number.isFinite(entryFee) || entryFee < 0 || entryFee > 100000 ||
        Math.abs(Math.round(entryFee * 100) - entryFee * 100) > 0.00001 || (type === 'Practice' && entryFee !== 0)) {
      throw new TestEngineError('Invalid tournament details or window.');
    }
    if (type === 'Pro' && process.env.ENABLE_SECURE_QUIZCLASH_PRO !== '1') {
      throw new TestEngineError('Paid tournaments require release approval.', 403);
    }
    const questions = validateQuestionSet(source);
    const tournament = adminDb.collection('quizClashTournaments').doc();
    const batch = adminDb.batch();
    batch.create(tournament, {
      title: title.trim(), startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString(),
      type, entryFee, board, standard, questionCount: questions.length, scoringVersion: 2,
      status: 'scheduled', registeredUsers: [], participantCount: 0, prizePool: 0, createdBy: uid,
    });
    batch.create(adminDb.doc(`quizClashPrivateSets/${tournament.id}`), { questions, board, standard });
    await batch.commit();
    return NextResponse.json({ id: tournament.id }, { status: 201 });
  } catch (error) {
    const known = error instanceof TestEngineError || error instanceof RequestAuthError;
    return NextResponse.json({ error: known ? error.message : 'Unable to create tournament.' }, { status: known ? error.status : 400 });
  }
}
