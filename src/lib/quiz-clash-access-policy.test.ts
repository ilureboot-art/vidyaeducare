import { describe, expect, it } from 'vitest';
import { evaluateQuizClashAccess } from './quiz-clash-access-policy';

const base = { studentId: 's1', activeStudent: true, validPaidEntitlement: false, mode: 'SELECTED_STUDENTS', nowMs: 1000 };
const approval = { studentId: 's1', active: true, expiresAtMs: null };
describe('QuizClash access policy', () => {
  it('allows active paid students despite unpaid restrictions', () => {
    expect(evaluateQuizClashAccess({...base, mode:'RESTRICT_ALL', validPaidEntitlement:true})).toBe('ELIGIBLE');
  });
  it('denies inactive paid students', () => {
    expect(evaluateQuizClashAccess({...base, activeStudent:false, validPaidEntitlement:true})).toBe('INACTIVE_STUDENT');
  });
  it('allows unpaid students only under the appropriate mode', () => {
    expect(evaluateQuizClashAccess({...base, mode:'ALLOW_ALL'})).toBe('ELIGIBLE');
    expect(evaluateQuizClashAccess({...base, mode:'RESTRICT_ALL', approval})).toBe('ACCESS_RESTRICTED');
  });
  it('fails closed for missing or invalid configuration', () => {
    for (const mode of [undefined, null, 'invalid']) expect(evaluateQuizClashAccess({...base, mode})).toBe('ACCESS_RESTRICTED');
  });
  it('allows a selected student with valid approval', () => {
    expect(evaluateQuizClashAccess({...base, approval})).toBe('ELIGIBLE');
    expect(evaluateQuizClashAccess({...base, approval:{...approval, expiresAtMs:1001}})).toBe('ELIGIBLE');
  });
  it('rejects missing, revoked and other-student approvals', () => {
    for (const a of [null, {...approval, active:false}, {...approval, studentId:'s2'}]) expect(evaluateQuizClashAccess({...base, approval:a})).toBe('APPROVAL_REQUIRED');
  });
  it('rejects expired and invalid expiry values', () => {
    for (const expiresAtMs of [999,1000,NaN,Infinity]) expect(evaluateQuizClashAccess({...base, approval:{...approval, expiresAtMs}})).toBe('APPROVAL_EXPIRED');
  });
});
