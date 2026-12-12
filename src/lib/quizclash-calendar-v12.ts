export function quizClashCalendar(startYear: number) {
  if (!Number.isInteger(startYear) || startYear < 2000 || startYear > 9998)
    throw Error("Invalid academic year");
  return Array.from({ length: 10 }, (_, i) => {
    const year = startYear + Math.floor((5 + i) / 12),
      month = ((5 + i) % 12) + 1;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return [15, lastDay].flatMap((day, cycle) => {
      const date = [
        year,
        String(month).padStart(2, "0"),
        String(day).padStart(2, "0"),
      ].join("-");
      const startsAt = new Date(date + "T19:00:00+05:30");
      const cycleId = "QC-" + date;
      return Array.from({ length: 7 }, (_, j) => ({
        id: cycleId + "-STD" + (j + 4),
        cycleId,
        standard: j + 4,
        academicStartYear: startYear,
        cycle: cycle + 1,
        localDate: date,
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 900000).toISOString(),
        timeZone: "Asia/Kolkata",
        questionCount: 25,
        durationSeconds: 900,
        entryFeePaise: 0,
        requiresPaidSubscription: false,
        status: "DRAFT" as const,
      }));
    });
  }).flat();
}
export function validateQuizCalendarIds(
  ids: readonly string[],
  existing: readonly string[] = [],
) {
  if (
    ids.length !== 140 ||
    new Set(ids).size !== 140 ||
    ids.some((id) => !id.trim())
  )
    throw Error("Invalid calendar inventory");
  const occupied = new Set(existing);
  if (ids.some((id) => occupied.has(id)))
    throw Error("Calendar conflicts with existing event");
}
