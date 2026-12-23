import {describe,it,expect} from 'vitest';
import {SPONSORSHIP_TITLE,SPONSORSHIP_CAPTION,SPONSORSHIP_SUMMARY,SPONSORSHIP_URL} from './sponsorship-promotion';
describe('public sponsorship share text',()=>{
 it('targets the public portal, not admin or payment URL',()=>{
  const u=new URL(SPONSORSHIP_URL);
  expect(u.protocol).toBe('https:');
  expect(u.pathname).toBe('/sponsorship');
  expect(u.search).toBe('');
 });
 it('describes the approved group, allocation and cycle policies with safe payment status',()=>{
  for(const v of ['13','80%','20%','₹10','₹1','1–15','16–','9167992350','subject to activation','No mandatory sponsorship']) expect(SPONSORSHIP_CAPTION).toContain(v);
  expect(SPONSORSHIP_TITLE).toContain('VIDYA EDUCARE');
  expect(SPONSORSHIP_SUMMARY).toContain('check the portal for payment availability');
  expect(SPONSORSHIP_CAPTION).not.toMatch(/upi:\/\/|@.*bank|guaranteed/i);
 });
 it('preserves bilingual content and canonical link in a WhatsApp URL',()=>{
  const message=[SPONSORSHIP_TITLE,SPONSORSHIP_CAPTION,SPONSORSHIP_URL].join('\n');
  const share=new URL('https://wa.me/?text='+encodeURIComponent(message));
  expect(share.searchParams.get('text')).toBe(message);
 });
});
