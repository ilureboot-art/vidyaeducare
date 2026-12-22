export type ResultState = {
  eventEndsAtMs: number;
  provisionalAtMs: number | null;
  finalAtMs: number | null;
  openObjections: number;
};
const HOUR = 3600000;
export function resultDeadlines(end: number) {
  if (
    !Number.isSafeInteger(end) ||
    end < 0 ||
    !Number.isSafeInteger(end + 72 * HOUR)
  )
    throw Error("Invalid event end");
  return {
    provisionalDue: end + HOUR,
    finalDue: end + 48 * HOUR,
    settlementTarget: end + 72 * HOUR,
  };
}
export function resultLifecycle(s: ResultState, now: number) {
  const deadlines = resultDeadlines(s.eventEndsAtMs);
  if (
    !Number.isSafeInteger(now) ||
    now < 0 ||
    !Number.isSafeInteger(s.openObjections) ||
    s.openObjections < 0
  )
    throw Error("Invalid state");
  const p = s.provisionalAtMs,
    f = s.finalAtMs;
  if (
    p !== null &&
    (!Number.isSafeInteger(p) ||
      p < s.eventEndsAtMs ||
      p > now ||
      !Number.isSafeInteger(p + 24 * HOUR))
  )
    throw Error("Invalid provisional timestamp");
  const objectionCloses = p === null ? null : p + 24 * HOUR;
  if (
    f !== null &&
    (!Number.isSafeInteger(f) ||
      objectionCloses === null ||
      f < objectionCloses ||
      f > now ||
      s.openObjections !== 0)
  )
    throw Error("Invalid final state");
  if (p === null && s.openObjections !== 0)
    throw Error("Objections require provisional result");
  return {
    ...deadlines,
    objectionCloses,
    canPublishProvisional: p === null && now >= s.eventEndsAtMs,
    canRegisterObjection: p !== null && f === null && now < objectionCloses!,
    canFinalize:
      p !== null &&
      f === null &&
      now >= objectionCloses! &&
      s.openObjections === 0,
    provisionalOverdue:
      p === null
        ? now > deadlines.provisionalDue
        : p > deadlines.provisionalDue,
    finalOverdue:
      f === null ? now > deadlines.finalDue : f > deadlines.finalDue,
    locked: f !== null,
    cashSettlementEnabled: false as const,
  };
}
