import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/firebase/admin-init';
import { FieldValue } from 'firebase-admin/firestore';
import { evaluateQuizClashAccess } from '@/lib/quiz-clash-access-policy';

export const dynamic = 'force-dynamic';
const config = adminDb.collection('quizClashAccessConfig').doc('policy');
const approvals = adminDb.collection('quizClashAccessApprovals');
const history = adminDb.collection('quizClashAccessHistory');
const modes = ['ALLOW_ALL', 'RESTRICT_ALL', 'SELECTED_STUDENTS'];
const validId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const reply = (data: unknown, status = 200) => NextResponse.json(data, {status, headers: {'Cache-Control':'private, no-store'}});
async function authenticate(request: NextRequest) {
  const token = request.headers.get('authorization');
  if (!token?.startsWith('Bearer ')) return null;
  try { return await adminAuth.verifyIdToken(token.slice(7), true); } catch { return null; }
}
function master(user: {email?: string}) {
  return ['admin@vidyaeducare.com','headadmin@vidyaeducare.com'].includes(user.email?.toLowerCase() || '');
}
function authorized(data: FirebaseFirestore.DocumentData | undefined) {
  return data?.status === 'Active' && ['Head Admin','Sub-admin'].includes(data.role);
}
export async function GET(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return reply({error:'Unauthorized'},401);
  try {
    const id = request.nextUrl.searchParams.get('studentId');
    if (!validId(id)) return reply({error:'Invalid student ID'},400);
    const result = await adminDb.runTransaction(async tx => {
      const student = (await tx.get(adminDb.collection('students').doc(id))).data();
      if (!student || student.parentId !== user.uid) return null;
      const policy = (await tx.get(config)).data();
      const approval = (await tx.get(approvals.doc(id))).data();
      const nowMs = Date.now();
      const e = student.mockTestEntitlement;
      const paid = e?.status === 'ACTIVE' && e?.accessType === 'PAID_SUBSCRIPTION' && e?.verifiedPaid === true &&
        Date.parse(e.startsAt) <= nowMs && Date.parse(e.expiresAt) > nowMs;
      return evaluateQuizClashAccess({studentId:id, activeStudent:student.archived !== true, validPaidEntitlement:paid === true, mode:policy?.mode,
        approval:approval ? {studentId:id, active:approval.active === true, expiresAtMs:approval.expiresAtMs} : null, nowMs});
    });
    return result === null ? reply({error:'Student not found'},404) : reply({decision:result});
  } catch { return reply({error:'Eligibility unavailable'},503); }
}
export async function POST(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return reply({error:'Unauthorized'},401);
  try {
    const body = await request.json();
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 500) return reply({error:'Valid reason required'},400);
    const action = body.action;
    const ids: string[] = action === 'MODE' ? [] : body.studentIds;
    if (action === 'MODE' ? !modes.includes(body.mode) : !['GRANT','REVOKE'].includes(action) || !Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(validId) || new Set(ids).size !== ids.length) return reply({error:'Invalid access update'},400);
    const expiry = action === 'GRANT' ? body.expiresAtMs ?? null : null;
    if (expiry !== null && (typeof expiry !== 'number' || !Number.isSafeInteger(expiry) || expiry <= Date.now())) return reply({error:'Invalid expiry'},400);
    const outcome = await adminDb.runTransaction(async tx => {
      const admin = await tx.get(adminDb.collection('admins').doc(user.uid));
      if (!master(user) && !authorized(admin.data())) return 403;
      const old = action === 'MODE' ? [(await tx.get(config)).data() || null] : await Promise.all(ids.map(async id => (await tx.get(approvals.doc(id))).data() || null));
      if (action !== 'MODE') {
        const students = await Promise.all(ids.map(id => tx.get(adminDb.collection('students').doc(id))));
        if (students.some(s => !s.exists)) return 404;
      }
      const stamp = FieldValue.serverTimestamp();
      if (action === 'MODE') tx.set(config,{mode:body.mode,updatedBy:user.uid,updatedAt:stamp});
      else ids.forEach(id => tx.set(approvals.doc(id),{studentId:id,active:action === 'GRANT',expiresAtMs:expiry,updatedBy:user.uid,updatedAt:stamp}));
      tx.create(history.doc(),{action,studentIds:ids,mode:action === 'MODE' ? body.mode : null,expiresAtMs:expiry,reason,adminUid:user.uid,createdAt:stamp,previous:old});
      return 200;
    });
    return outcome === 200 ? reply({ok:true}) : reply({error:outcome === 403 ? 'Forbidden' : 'Student not found'},outcome);
  } catch { return reply({error:'Access update failed'},500); }
}
