import {describe,it,expect} from 'vitest';
import {REFERRAL_BONUS_MODES,parseReferralBonusPolicy,allowsLegacyBonus,allowsRegistrationBonus} from './referral-bonus-policy';
describe('exclusive referral bonus policy',()=>{
 it.each(REFERRAL_BONUS_MODES)('selects exactly one payout policy for %s',mode=>{
  expect(allowsRegistrationBonus(mode)).toBe(mode==='REGISTRATION');
  expect(allowsLegacyBonus(mode)).toBe(mode==='LEGACY_PAID_SUBSCRIPTION');
  expect(allowsRegistrationBonus(mode)&&allowsLegacyBonus(mode)).toBe(false);
 });
 it('preserves legacy behavior on deployments without a policy and fails closed for malformed stored policies',()=>{
  expect(parseReferralBonusPolicy(false,undefined)).toEqual({mode:'LEGACY_PAID_SUBSCRIPTION',version:0});
  expect(parseReferralBonusPolicy(true,{mode:'REGISTRATION',version:2})).toEqual({mode:'REGISTRATION',version:2});
  expect(parseReferralBonusPolicy(true,{mode:'BOTH',version:3})).toEqual({mode:'OFF',version:3});
  expect(parseReferralBonusPolicy(true,{mode:'REGISTRATION'}).mode).toBe('OFF');
 });
});
