import { NextRequest, NextResponse } from "next/server";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import {
  quizClashCalendar,
  validateQuizCalendarIds,
} from "@/lib/quizclash-calendar-v12";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const actor = await verifyRequester(request, true, true);
    if (!actor.permissions.includes("academic"))
      return NextResponse.json(
        { error: "Academic permission required" },
        { status: 403, headers },
      );
    const raw = request.nextUrl.searchParams.get("year") ?? "";
    if (!/^20\d{2}$/.test(raw))
      return NextResponse.json(
        { error: "Invalid academic year" },
        { status: 400, headers },
      );
    const events = quizClashCalendar(Number(raw));
    validateQuizCalendarIds(events.map((e) => e.id));
    return NextResponse.json(
      {
        events,
        total: events.length,
        previewOnly: true,
        published: false,
        cashSettlementEnabled: false,
      },
      { headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to preview calendar",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
