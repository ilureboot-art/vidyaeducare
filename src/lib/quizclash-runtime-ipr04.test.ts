import { describe, it, expect } from "vitest";
import { canActivateQuizClashAssessment, assertQuizClashRuntimeReady } from "./quizclash-runtime-ipr04";
const ready = { unattendedWorkerVerified: true, boundedDelayVerified: true, authenticatedDeliveryVerified: true, retryAndRecoveryVerified: true };
describe("IPR-04 activation", () => {
  it("requires explicit activation", () => {
    for (const flag of [undefined, null, false, true, "0", "true"]) expect(canActivateQuizClashAssessment(flag, ready)).toBe(false);
  });
  it("requires every readiness condition", () => {
    for (const key of Object.keys(ready)) {
      const incomplete = { ...ready, [key]: false };
      expect(canActivateQuizClashAssessment("1", incomplete)).toBe(false);
      expect(() => assertQuizClashRuntimeReady("1", incomplete)).toThrow();
    }
  });
  it("allows only fully verified activation", () => {
    expect(canActivateQuizClashAssessment("1", ready)).toBe(true);
  });
});
