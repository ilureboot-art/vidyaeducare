/**
 * IPR-04 runtime admission gate.
 * The secure assessment implementation is staged independently from any
 * Cloud Scheduler permission. A successful code deployment is not an
 * authorization to accept competitive attempts.
 */
export const QUIZCLASH_RUNTIME_FLAG = "ENABLE_QUIZCLASH_ASSESSMENT_V12" as const;

export type ExpiryReadiness = {
  unattendedWorkerVerified: boolean;
  boundedDelayVerified: boolean;
  authenticatedDeliveryVerified: boolean;
  retryAndRecoveryVerified: boolean;
};

export function canActivateQuizClashAssessment(
  flag: unknown,
  readiness: ExpiryReadiness,
): boolean {
  return (
    flag === "1" &&
    readiness.unattendedWorkerVerified === true &&
    readiness.boundedDelayVerified === true &&
    readiness.authenticatedDeliveryVerified === true &&
    readiness.retryAndRecoveryVerified === true
  );
}

export function assertQuizClashRuntimeReady(
  flag: unknown,
  readiness: ExpiryReadiness,
): void {
  if (!canActivateQuizClashAssessment(flag, readiness)) {
    throw new Error("QuizClash assessment remains on publication hold");
  }
}
