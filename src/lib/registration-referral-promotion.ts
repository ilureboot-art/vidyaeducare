import {referralBonusMessage,type ReferralBonusMode} from './referral-bonus-policy';
export const REGISTRATION_REFERRAL_AMOUNT = 5;
export const REGISTRATION_REFERRAL_POLICY = "Earn ₹5 in your wallet for each genuinely new account registered using your Referral / IBA code. Only the referring registered user or IBA receives ₹5, once per new account; no purchase is required. The new registrant receives no referral bonus.";
export function registrationReferralCode(value: unknown): string {
  return typeof value === 'string' && /^[A-Z0-9_-]{3,64}$/.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : '';
}
export function referralPromotionUrl(url: string, code: string): string {
  const link = new URL(url);
  if (registrationReferralCode(code)) link.searchParams.set('ref', registrationReferralCode(code));
  return link.toString();
}
export function registrationShareMessage(url: string, code: string, mode?:ReferralBonusMode): string {
  return `Join Vidya EduCare for MockArena practice, QuizClash and bilingual AI learning tools.\n${code ? 'My Referral / IBA code: '+code+'\n'+(mode ? referralBonusMessage(mode) : 'Referral rewards are subject to the current policy.')+'\n' : ''}Register here: ${url}`;
}
