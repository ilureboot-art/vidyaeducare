import {it,expect} from 'vitest';
import {mockOverride,mockClose} from './mock-window';
import {attemptWindow} from './server-test-engine';
it('allows sequential mock subjects and full-duration starts up to the cutoff',()=>{
  const open='2027-06-06T11:00:00+05:30',close='2027-06-06T13:00:00+05:30';
  const t=mockOverride(open,close,20,0);
  const start=Date.parse(open),end=Date.parse(close);
  expect(mockClose(t).getTime()).toBe(end);
  expect(attemptWindow(t,start+1200000).deadline).toBe(start+2400000);
  expect(attemptWindow(t,end-1200000).deadline).toBe(end);
  expect(()=>attemptWindow(t,end-1199999)).toThrow();
  expect(attemptWindow(t,end).live).toBe(false);
  expect(()=>mockOverride(open,close,121,0)).toThrow();
  expect(()=>mockOverride(open,close,20,start)).toThrow();
});
