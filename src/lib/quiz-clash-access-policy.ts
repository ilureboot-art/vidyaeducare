export type QuizClashAccessMode =
  "ALLOW_ALL" | "RESTRICT_ALL" | "SELECTED_STUDENTS";

export type QuizClashApproval = {
  studentId: string;
  active: boolean;
  expiresAtMs: number | null;
};

export type QuizClashAccessDecision =
  | "ELIGIBLE"
  | "INACTIVE_STUDENT"
  | "ACCESS_RESTRICTED"
  | "APPROVAL_REQUIRED"
  | "APPROVAL_EXPIRED";

// Inputs must be assembled from trusted server records, never request claims.
export function evaluateQuizClashAccess(input: {
  studentId: string;
  activeStudent: boolean;
  validPaidEntitlement: boolean;
  mode: unknown;
  approval?: QuizClashApproval | null;
  nowMs: number;
}): QuizClashAccessDecision {
  if (
    !input.studentId ||
    input.activeStudent !== true ||
    !Number.isFinite(input.nowMs)
  )
    return "INACTIVE_STUDENT";
  if (input.validPaidEntitlement === true) return "ELIGIBLE";
  if (input.mode === "ALLOW_ALL") return "ELIGIBLE";
  if (input.mode !== "SELECTED_STUDENTS") return "ACCESS_RESTRICTED";
  const approval = input.approval;
  if (
    !approval ||
    approval.studentId !== input.studentId ||
    approval.active !== true
  )
    return "APPROVAL_REQUIRED";
  if (
    approval.expiresAtMs !== null &&
    (!Number.isFinite(approval.expiresAtMs) ||
      approval.expiresAtMs <= input.nowMs)
  )
    return "APPROVAL_EXPIRED";
  return "ELIGIBLE";
}

type RecordData = FirebaseFirestore.DocumentData;
export function accessRecord(
  id: string,
  s: RecordData,
  mode: unknown,
  a: RecordData | undefined,
  nowMs: number,
) {
  const e = s.mockTestEntitlement;
  const paid =
    e?.status === "ACTIVE" &&
    e.accessType === "PAID_SUBSCRIPTION" &&
    e.verifiedPaid === true &&
    typeof e.startsAt === "string" &&
    typeof e.expiresAt === "string" &&
    Date.parse(e.startsAt) <= nowMs &&
    Date.parse(e.expiresAt) > nowMs;
  const decision = evaluateQuizClashAccess({
    studentId: id,
    activeStudent:
      (s.archived === false || s.archived === undefined) && activeParent(s),
    validPaidEntitlement: paid,
    mode,
    approval: a
      ? { studentId: a.studentId, active: a.active, expiresAtMs: a.expiresAtMs }
      : null,
    nowMs,
  });
  return {
    decision,
    paid,
    mode:
      mode === "ALLOW_ALL" || mode === "SELECTED_STUDENTS"
        ? mode
        : "RESTRICT_ALL",
    checkedAtMs: nowMs,
  };
}

export function competitionStandard(value: unknown) {
  const match = /^(4|5|6|7|8|9|1[012])(?:th)?$/.exec(String(value));
  return match ? Number(match[1]) : null;
}
export function activeParent(profile: RecordData | undefined) {
  return (
    !!profile &&
    [profile.status, profile.accountStatus].every(
      (value) =>
        value === undefined || value === "Active" || value === "ACTIVE",
    )
  );
}
