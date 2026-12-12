import { describe, it, expect } from "vitest";
import {
  resultDeadlines,
  resultLifecycle,
} from "./quizclash-result-lifecycle-v12";
const h = 3600000,
  end = 100 * h;
const initial = {
  eventEndsAtMs: end,
  provisionalAtMs: null,
  finalAtMs: null,
  openObjections: 0,
};
const published = { ...initial, provisionalAtMs: end + h };
describe("result lifecycle", () => {
  it("sets deadlines", () =>
    expect(resultDeadlines(end)).toEqual({
      provisionalDue: end + h,
      finalDue: end + 48 * h,
      settlementTarget: end + 72 * h,
    }));
  it("blocks early publication", () =>
    expect(resultLifecycle(initial, end - 1).canPublishProvisional).toBe(
      false,
    ));
  it("allows publication at end", () =>
    expect(resultLifecycle(initial, end).canPublishProvisional).toBe(true));
  it("flags late publication", () =>
    expect(resultLifecycle(initial, end + h + 1).provisionalOverdue).toBe(
      true,
    ));
  it("opens objection window", () =>
    expect(resultLifecycle(published, end + h).canRegisterObjection).toBe(
      true,
    ));
  it("closes objection window after 24 hours", () =>
    expect(resultLifecycle(published, end + 25 * h).canRegisterObjection).toBe(
      false,
    ));
  it("blocks premature finalization", () =>
    expect(resultLifecycle(published, end + 25 * h - 1).canFinalize).toBe(
      false,
    ));
  it("allows finalization after window", () =>
    expect(resultLifecycle(published, end + 25 * h).canFinalize).toBe(true));
  it("blocks unresolved objections", () =>
    expect(
      resultLifecycle({ ...published, openObjections: 1 }, end + 26 * h)
        .canFinalize,
    ).toBe(false));
  it("flags overdue final result", () =>
    expect(resultLifecycle(published, end + 49 * h).finalOverdue).toBe(true));
  it("locks final result", () =>
    expect(
      resultLifecycle({ ...published, finalAtMs: end + 25 * h }, end + 26 * h)
        .locked,
    ).toBe(true));
  it("rejects premature final state", () =>
    expect(() =>
      resultLifecycle({ ...published, finalAtMs: end + 2 * h }, end + 26 * h),
    ).toThrow());
  it("rejects objections without publication", () =>
    expect(() =>
      resultLifecycle({ ...initial, openObjections: 1 }, end),
    ).toThrow());
  it("disables cash settlement", () =>
    expect(resultLifecycle(initial, end).cashSettlementEnabled).toBe(false));
});
