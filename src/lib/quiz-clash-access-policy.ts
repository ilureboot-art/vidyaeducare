export type QuizClashAccessMode = 'ALLOW_ALL' | 'RESTRICT_ALL' | 'SELECTED_STUDENTS';

export type QuizClashApproval = {
  studentId: string;
  active: boolean;
  expiresAtMs: number | null;
};

export type QuizClashAccessDecision =
  | 'ELIGIBLE'
  | 'INACTIVE_STUDENT'
  | 'ACCESS_RESTRICTED'
  | 'APPROVAL_REQUIRED'
  | 'APPROVAL_EXPIRED';

// Inputs must be assembled from trusted server records, never request claims.
export function evaluateQuizClashAccess(input: {
  studentId: string;
  activeStudent: boolean;
  validPaidEntitlement: boolean;
  mode: unknown;
  approval?: QuizClashApproval | null;
  nowMs: number;
}): QuizClashAccessDecision {
  if (!input.studentId || input.activeStudent !== true || !Number.isFinite(input.nowMs)) return 'INACTIVE_STUDENT';
  if (input.validPaidEntitlement === true) return 'ELIGIBLE';
  if (input.mode === 'ALLOW_ALL') return 'ELIGIBLE';
  if (input.mode !== 'SELECTED_STUDENTS') return 'ACCESS_RESTRICTED';
  const approval = input.approval;
  if (!approval || approval.studentId !== input.studentId || approval.active !== true) return 'APPROVAL_REQUIRED';
  if (approval.expiresAtMs !== null &&
      (!Number.isFinite(approval.expiresAtMs) || approval.expiresAtMs <= input.nowMs)) return 'APPROVAL_EXPIRED';
  return 'ELIGIBLE';
}
