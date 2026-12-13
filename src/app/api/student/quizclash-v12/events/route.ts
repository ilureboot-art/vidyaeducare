import {
  activeParent,
  competitionStandard,
} from "@/lib/quiz-clash-access-policy";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { quizClashCalendar } from "@/lib/quizclash-calendar-v12";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { uid } = await verifyRequester(request);
    const studentId = request.nextUrl.searchParams.get("studentId") ?? "",
      year = Number(request.nextUrl.searchParams.get("year"));
    if (
      !/^[A-Za-z0-9_-]{1,100}$/.test(studentId) ||
      !Number.isInteger(year) ||
      year < 2000 ||
      year > 2098
    )
      return NextResponse.json(
        { error: "Invalid scope" },
        { status: 400, headers },
      );
    const parent = (await adminDb.collection("users").doc(uid).get()).data();
    const student = (
      await adminDb.collection("students").doc(studentId).get()
    ).data();
    if (
      !student ||
      !activeParent(parent) ||
      student.parentId !== uid ||
      student.archived === true ||
      student.academic?.board !== "SSC"
    )
      return NextResponse.json(
        { error: "Student unavailable" },
        { status: 404, headers },
      );
    const calendar = quizClashCalendar(year).filter(
      (e) => e.standard === competitionStandard(student.academic?.standard),
    );
    const events = await Promise.all(
      calendar.map(async (e) => {
        const id = createHash("sha256")
          .update(JSON.stringify([e.id, studentId]))
          .digest("hex");
        const [event, attempt] = await Promise.all([
          adminDb.collection("quizClashEventsV12").doc(e.id).get(),
          adminDb.collection("quizClashAttemptsV12").doc(id).get(),
        ]);
        const d = event.data(),
          a = attempt.data();
        if (
          !d ||
          d.status !== "PUBLISHED" ||
          d.entryFeePaise !== 0 ||
          d.requiresPaidSubscription !== false ||
          d.standard !== e.standard ||
          d.startsAt !== e.startsAt ||
          d.endsAt !== e.endsAt ||
          !Array.isArray(d.mediums) ||
          !d.mediums.includes(a?.medium ?? student.academic?.language)
        )
          return null;
        if (
          a &&
          (a.parentId !== uid ||
            a.studentId !== studentId ||
            a.eventId !== e.id)
        )
          return null;
        return {
          id: e.id,
          standard: e.standard,
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          status: a?.status ?? "UNREGISTERED",
          medium: a?.medium ?? student.academic?.language,
        };
      }),
    );
    return NextResponse.json(
      { events: events.filter(Boolean), serverNow: Date.now() },
      { headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to load competitions",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
