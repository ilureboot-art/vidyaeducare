import { describe, it, expect } from "vitest";
import {
  quizClashCalendar,
  validateQuizCalendarIds,
} from "./quizclash-calendar-v12";
describe("QuizClash calendar", () => {
  const events = quizClashCalendar(2026);
  it("generates 140 events", () => expect(events).toHaveLength(140));
  it("generates unique IDs", () =>
    expect(new Set(events.map((e) => e.id)).size).toBe(140));
  it("generates 20 cycles", () =>
    expect(new Set(events.map((e) => e.cycleId)).size).toBe(20));
  it("generates 20 events per standard", () => {
    for (let s = 4; s <= 10; s++)
      expect(events.filter((e) => e.standard === s)).toHaveLength(20);
  });
  it("starts June 15", () => expect(events[0].localDate).toBe("2026-06-15"));
  it("ends March 31", () => expect(events[139].localDate).toBe("2027-03-31"));
  it("handles February", () =>
    expect(events.some((e) => e.localDate === "2027-02-28")).toBe(true));
  it("handles leap February", () =>
    expect(
      quizClashCalendar(2027).some((e) => e.localDate === "2028-02-29"),
    ).toBe(true));
  it("starts at 19:00 IST", () =>
    expect(events.every((e) => e.startsAt.endsWith("T13:30:00.000Z"))).toBe(
      true,
    ));
  it("lasts 900 seconds", () =>
    expect(
      events.every(
        (e) => Date.parse(e.endsAt) - Date.parse(e.startsAt) === 900000,
      ),
    ).toBe(true));
  it("is free for all registered students", () =>
    expect(
      events.every((e) => e.entryFeePaise === 0 && !e.requiresPaidSubscription),
    ).toBe(true));
  it("creates draft events with 25 questions", () =>
    expect(
      events.every((e) => e.status === "DRAFT" && e.questionCount === 25),
    ).toBe(true));
  it("rejects invalid years", () =>
    expect(() => quizClashCalendar(2026.5)).toThrow());
  it("accepts valid inventory", () =>
    expect(() =>
      validateQuizCalendarIds(events.map((e) => e.id)),
    ).not.toThrow());
  it("rejects duplicate inventory", () =>
    expect(() =>
      validateQuizCalendarIds(Array(140).fill("duplicate")),
    ).toThrow());
  it("rejects existing event conflicts", () =>
    expect(() =>
      validateQuizCalendarIds(
        events.map((e) => e.id),
        [events[0].id],
      ),
    ).toThrow());
  it("rejects incomplete inventory", () =>
    expect(() => validateQuizCalendarIds([])).toThrow());
});
