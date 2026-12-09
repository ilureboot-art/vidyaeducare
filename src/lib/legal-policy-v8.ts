/** Owner-approved V8.0 policy. No runtime override for monetary rewards.
 * Integration required at every server mutation and legacy client path.
 * Historical financial obligations are outside this new-award gate.
 */
export const LEGAL_POLICY_V8 = Object.freeze({
  version: '8.0',
  mockArenaCashAwards: false,
  quizClashCashAwards: false,
  quizClashPaidEntry: false,
  monetaryGiftRewards: false,
  rankBasedPaidSubscriptionRewards: false,
  xpRedemption: false,
  sponsorshipCollection: false,
  sponsorshipWalletDebit: false,
  annualSubscriptionPaise: 770000,
  sixMonthSubscriptionPaise: 385000,
  aiDoubtSolverMonthlyPaise: 75000,
  aiNotesGeneratorMonthlyPaise: 75000,
} as const);

export type RestrictedOperation =
  | 'mockArenaCashAwards' | 'quizClashCashAwards' | 'quizClashPaidEntry'
  | 'monetaryGiftRewards' | 'rankBasedPaidSubscriptionRewards'
  | 'xpRedemption' | 'sponsorshipCollection' | 'sponsorshipWalletDebit';

export function assertNewMonetaryOperationAllowed(operation: RestrictedOperation): never {
  throw new Error('LEGAL_POLICY_V8_BLOCKED: ' + operation);
}

export function meetsAcademicMerit(correct: number, total: number): boolean {
  return Number.isSafeInteger(correct) && total === 25 &&
    correct >= 0 && correct <= total && correct * 5 > total * 4;
}
