import { stagedAssessmentHandler } from "@/lib/quizclash-runtime-handler-ipr04";
import { NextRequest, NextResponse } from "next/server";
import { GET as eligibility } from "@/app/api/quiz-clash/access/route";

// IPR-03 is admission review only. No event, session or answer may be written.
export async function POST(request: NextRequest) {
  const body = await request.clone().json().catch(() => null);
  if (["start", "save", "submit"].includes(body?.action)) return stagedAssessmentHandler(request);
  if (body?.action !== "register" || typeof body.studentId !== "string")
    return NextResponse.json(
      { error: "Competition unavailable" },
      { status: 423 },
    );
  const url = new URL("/api/quiz-clash/access", request.url);
  url.searchParams.set("studentId", body.studentId);
  const check = await eligibility(
    new NextRequest(url, { headers: request.headers }),
  );
  if (!check.ok) return check;
  const { decision } = await check.json();
  return NextResponse.json(
    { decision, registered: false, registrationEnabled: false },
    {
      status: decision === "ELIGIBLE" ? 423 : 403,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
