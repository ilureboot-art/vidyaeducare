import { NextResponse } from 'next/server';
import { normalizeSelections, publicQuestions, scoreSelections } from '@/lib/server-test-engine';
import { TRIAL_QUESTIONS } from '@/lib/trial-questions';

export function GET() {
  return NextResponse.json({ questions: publicQuestions(TRIAL_QUESTIONS) });
}

export async function POST(request: Request) {
  try {
    const input = await request.text();
    if (input.length > 1024) return NextResponse.json({ error: 'Selection payload is too large.' }, { status: 413 });
    const selections = normalizeSelections(JSON.parse(input), TRIAL_QUESTIONS);
    const { rawScore } = scoreSelections(TRIAL_QUESTIONS, selections);
    return NextResponse.json({ rawScore });
  } catch {
    return NextResponse.json({ error: 'Invalid trial selections.' }, { status: 400 });
  }
}
