import type { ScheduledTest } from './test-schedule';
import type { TestSet } from './question-bank';

export const SCHEDULE_HEADERS = ['test_set_id', 'test_set_name', 'standard', 'subject_name', 'date', 'time', 'duration_minutes'] as const;
export const RESCHEDULE_HEADERS = ['schedule_id', 'test_set_id', 'test_set_name', 'standard', 'subject_name', 'current_date', 'current_time', 'date', 'time', 'duration_minutes'] as const;
export const SCHEDULE_TIME_ZONE = 'Asia/Kolkata';

export type ScheduleDraft = {
  row: number;
  testSet: TestSet;
  schedule?: ScheduledTest;
  dateTime: string;
  duration: number;
  errors: string[];
};

export function istParts(date: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SCHEDULE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: string) => parts.find(part => part.type === type)?.value || '';
  return { date: `${value('year')}-${value('month')}-${value('day')}`, time: `${value('hour')}:${value('minute')}` };
}

export function parseIstDateTime(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [year, month, date] = day.split('-').map(Number);
  if (year < 2000 || month < 1 || month > 12 || date < 1 || date > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const parsed = new Date(`${day}T${time}:00+05:30`);
  const parts = istParts(parsed);
  return parts.date === day && parts.time === time ? parsed.toISOString() : null;
}

export function parseDurationMinutes(value: string | undefined): number | null {
  const normalized = (value || '')
    .trim()
    .replace(/[०-९]/g, digit => String('०१२३४५६७८९'.indexOf(digit)));

  // Spreadsheet programs commonly serialize a whole number as 30.0 or 30.00.
  if (!/^\d+(?:\.0+)?$/.test(normalized)) return null;

  const duration = Number(normalized);
  return Number.isInteger(duration) && duration >= 1 && duration <= 300 ? duration : null;
}

export function buildScheduleReuseRows(
  schedules: ScheduledTest[],
  sets: TestSet[],
): { rows: Record<string, string>[]; skippedScheduleIds: string[] } {
  const rows: Record<string, string>[] = [];
  const skippedScheduleIds: string[] = [];

  for (const schedule of schedules) {
    const testSet = sets.find(item => item.id === schedule.testSetId);
    if (!testSet) {
      skippedScheduleIds.push(schedule.id);
      continue;
    }
    const current = istParts(new Date(schedule.dateTime));
    rows.push({
      test_set_id: testSet.id,
      test_set_name: testSet.name,
      standard: testSet.standard,
      subject_name: testSet.subject,
      date: current.date,
      time: current.time,
      duration_minutes: String(schedule.duration),
    });
  }

  return { rows, skippedScheduleIds };
}

export function validateConfirmableDrafts(
  drafts: ScheduleDraft[],
  mode: 'schedule' | 'reschedule',
  now = new Date(),
): string | null {
  if (mode === 'reschedule' && drafts.some(draft => new Date(draft.dateTime).getTime() <= now.getTime())) {
    return 'A proposed reschedule time has passed; upload a fresh CSV.';
  }
  return null;
}

export function validateScheduleRows(
  rows: Record<string, string>[], mode: 'schedule' | 'reschedule',
  sets: TestSet[], schedules: ScheduledTest[], now = new Date(),
): ScheduleDraft[] {
  const seen = new Set<string>();
  return rows.map((row, index) => {
    const errors: string[] = [];
    const testSet = sets.find(item => item.id === row.test_set_id?.trim());
    const schedule = schedules.find(item => item.id === row.schedule_id?.trim());
    const identity = mode === 'schedule'
      ? `${row.test_set_id?.trim()}|${row.date?.trim()}|${row.time?.trim()}`
      : row.schedule_id?.trim();
    if (!testSet) errors.push('Unknown test_set_id');
    else {
      if (row.test_set_name?.trim() !== testSet.name.trim()) errors.push('Test set name does not match test_set_id');
      if (row.standard?.trim() !== testSet.standard.trim()) errors.push('Standard does not match test_set_id');
      if (row.subject_name?.trim() !== testSet.subject.trim()) errors.push('Subject name does not match test_set_id');
    }
    if (!identity || seen.has(identity)) errors.push('Duplicate or missing schedule identity');
    seen.add(identity);
    if (mode === 'reschedule') {
      if (!schedule) errors.push('Unknown schedule_id');
      else {
        if (schedule.closesAt) errors.push('Use the window editor to reschedule sessions with a closing time');
        if (schedule.testSetId !== row.test_set_id?.trim()) errors.push('Schedule belongs to another test set');
        if (new Date(schedule.dateTime).getTime() <= now.getTime()) errors.push('Only upcoming sessions can be rescheduled');
        const current = istParts(new Date(schedule.dateTime));
        if (current.date !== row.current_date?.trim() || current.time !== row.current_time?.trim()) errors.push('Schedule changed after CSV download; download a fresh CSV');
      }
    }
    const dateTime = parseIstDateTime(
      (row.date || (mode === 'reschedule' ? row.new_date : ''))?.trim() || '',
      (row.time || (mode === 'reschedule' ? row.new_time : ''))?.trim() || '',
    );
    if (!dateTime) errors.push('Invalid date/time; use YYYY-MM-DD and HH:mm (Asia/Kolkata)');
    else if (mode === 'reschedule' && new Date(dateTime).getTime() <= now.getTime()) errors.push('Rescheduled time must be in the future');
    const value = row.duration_minutes || (mode === 'reschedule' ? row.new_duration_minutes : '');
    const parsedDuration = parseDurationMinutes(value);
    const duration = parsedDuration ?? Number.NaN;
    if (parsedDuration === null) errors.push('Duration must be an integer from 1 to 300');
    if (mode === 'schedule' && dateTime && schedules.some(existing => existing.testSetId === testSet?.id && existing.dateTime === dateTime)) errors.push('This test set is already scheduled at this time');
    return { row: index + 2, testSet: testSet as TestSet, schedule, dateTime: dateTime || '', duration, errors };
  });
}
