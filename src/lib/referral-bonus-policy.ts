export const REFERRAL_BONUS_MODES = ['LEGACY_PAID_SUBSCRIPTION', 'REGISTRATION', 'OFF'] as const;
export type ReferralBonusMode = typeof REFERRAL_BONUS_MODES[number];
export type ReferralBonusPolicy = { mode: ReferralBonusMode; version: number };
export const REFERRAL_POLICY_COLLECTION = 'referralRewardPolicies';
export const REFERRAL_POLICY_ID = 'current';
export const DEFAULT_REFERRAL_POLICY: ReferralBonusPolicy = {mode:'LEGACY_PAID_SUBSCRIPTION',version:0};
export function isReferralBonusMode(value:unknown):value is ReferralBonusMode {
  return typeof value==='string' && REFERRAL_BONUS_MODES.includes(value as ReferralBonusMode);
}
export function parseReferralBonusPolicy(exists:boolean, data: unknown): ReferralBonusPolicy {
  if (!exists) return {...DEFAULT_REFERRAL_POLICY};
  if (!data || typeof data!=='object') return {mode:'OFF',version:0};
  const record=data as Record<string,unknown>;
  const version=typeof record.version==='number' && Number.isSafeInteger(record.version) && record.version>0?record.version:0;
  return {mode:version && isReferralBonusMode(record.mode)?record.mode:'OFF',version};
}
export function allowsRegistrationBonus(mode:ReferralBonusMode):boolean { return mode==='REGISTRATION'; }
export function allowsLegacyBonus(mode:ReferralBonusMode):boolean { return mode==='LEGACY_PAID_SUBSCRIPTION'; }
export const REFERRAL_BONUS_LABELS: Record<ReferralBonusMode,string> = {
  LEGACY_PAID_SUBSCRIPTION: 'Old bonus — ₹5 each after first eligible paid Mock Test subscription',
  REGISTRATION: 'New bonus — ₹5 only to the referring user / IBA for an eligible new registration',
  OFF: 'All ordinary referral bonuses off',
};
export function referralBonusMessage(mode:ReferralBonusMode):string {
  return mode==='REGISTRATION'?'Only the referring user or IBA receives ₹5 once for an eligible new account registration. No subscription purchase is required. The new user receives ₹0.':mode==='LEGACY_PAID_SUBSCRIPTION'?'The existing subscription-based reward applies once after a qualifying first paid Mock Test subscription: ₹5 to the referrer and ₹5 to the subscriber.': 'Referral bonuses are currently paused. Referral codes can still be used for attribution. IBA sales commissions are separate.';
}
