export const POLICY = { tests:20, questions:25, minutes:15, monthlyRewardPaise:200000, prizesPaise:[25000,20000,15000,10000,5000] } as const;
export type Access = 'FREE'|'PAID';
export function allocate(ids: readonly string[]): string[][] {
 const n=ids.length;
 if(new Set(ids).size!==n || ids.some(x=>!x.trim())) throw Error('Invalid chapter IDs');
 if(n===10) return ids.flatMap(x=>[[x],[x]]);
 if(n<20||n>40) throw Error('Approved allocation required');
 const singles=40-n;
 const groups=ids.slice(0,singles).map(x=>[x]);
 for(let i=singles;i<n;i+=2) groups.push(ids.slice(i,i+2));
 return groups;
}
export function scheduleSlots(startYear:number) {
 if(!Number.isInteger(startYear)||startYear<2000||startYear>9998) throw Error('Invalid academic year');
 return Array.from({length:20},(_,i)=>{const m=5+Math.floor(i/2);return {sequence:i+1,year:startYear+Math.floor(m/12),month:m%12+1,monthlyTestNumber:i%2+1};});
}
export function accessMode(languageCode:string|null, override?:Access):Access {
 // V12.1: only Marathi and Hindi language subjects are free.
 // Retain the parameter for caller compatibility; legacy overrides cannot bypass this policy.
 void override;
 return ['mr','hi'].includes(languageCode??'')?'FREE':'PAID';
}
export function above80(score:number,max:number):boolean {
 return Number.isFinite(score)&&Number.isFinite(max)&&max>0&&score>=0&&score<=max&&score*5>max*4;
}
export type Attempt={studentId:string;standard:number;testId:string;access:Access;verifiedPaid:boolean;live:boolean;valid:boolean;score:number;max:number};
export function competitive(a:Attempt):boolean {return a.access==='PAID'&&a.verifiedPaid&&a.live&&a.valid&&Number.isFinite(a.score)&&Number.isFinite(a.max)&&a.max>0&&a.score>=0&&a.score<=a.max;}
export function perTestCash(a:Attempt):boolean {return competitive(a)&&above80(a.score,a.max);}
// Input must be server-filtered to one academic month and one student/standard.
export function monthlyCandidate(attempts:readonly Attempt[]) {
 const paid=attempts.filter(competitive);
 if(new Set(paid.map(a=>a.testId)).size!==paid.length||new Set(paid.map(a=>a.studentId+':'+a.standard)).size>1) throw Error('Invalid monthly aggregation scope');
 const score=paid.reduce((s,a)=>s+a.score,0),max=paid.reduce((s,a)=>s+a.max,0);
 return {score,max,eligible:above80(score,max),count:paid.length};
}

export const ACADEMIC_MEDIA = ['MARATHI', 'ENGLISH', 'SEMI_ENGLISH'] as const;
export type AcademicMedium = typeof ACADEMIC_MEDIA[number];

export type ScheduledAcademicSlot = ReturnType<typeof scheduleSlots>[number] & {
  startsAt: string;
  durationSeconds: number;
};

export function academicSlotDates(startYear: number, localDates: readonly string[]): ScheduledAcademicSlot[] {
  const slots = scheduleSlots(startYear);
  if (localDates.length !== slots.length || new Set(localDates).size !== slots.length) {
    throw new Error('Provide a distinct local date and time for each of the 20 slots');
  }
  return slots.map((slot, index) => {
    const local = localDates[index];
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) {
      throw new Error(`Slot ${slot.sequence} requires YYYY-MM-DDTHH:mm in Asia/Kolkata`);
    }
    const date = new Date(`${local}:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== local ||
        date.getUTCFullYear() !== slot.year || date.getUTCMonth() + 1 !== slot.month) {
      throw new Error(`Slot ${slot.sequence} must have a valid date in its assigned academic month`);
    }
    if (index > 0 && Date.parse(`${local}:00Z`) - Date.parse(`${localDates[index - 1]}:00Z`) < POLICY.minutes * 60_000) {
      throw new Error('Slots must be ordered and cannot overlap');
    }
    return { ...slot, startsAt: new Date(`${local}:00+05:30`).toISOString(), durationSeconds: POLICY.minutes * 60 };
  });
}

export type AcademicPolicyVersion = {
  version: number;
  effectiveFrom: string;
  access: Access;
};

export function academicAccessSnapshot(
  languageCode: string | null,
  versions: readonly AcademicPolicyVersion[],
  startsAt: string,
) {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(startsAt)) throw new Error('An explicit time zone is required');
  const time = Date.parse(startsAt);
  if (!Number.isFinite(time)) throw new Error('Invalid assessment start time');
  const active = versions
    .filter(policy => Date.parse(policy.effectiveFrom) <= time)
    .sort((a, b) => b.version - a.version)[0];
  return {
    access: accessMode(languageCode, active?.access),
    policyVersion: active?.version ?? 0,
    effectiveFrom: active?.effectiveFrom ?? null,
  };
}

export function standardTopperCandidates(attempts: readonly Attempt[]) {
  const groups = new Map<number, Map<string, Attempt[]>>();
  for (const attempt of attempts.filter(competitive)) {
    if (!Number.isInteger(attempt.standard) || attempt.standard < 4 || attempt.standard > 10) continue;
    const students = groups.get(attempt.standard) ?? new Map<string, Attempt[]>();
    const records = students.get(attempt.studentId) ?? [];
    records.push(attempt);
    students.set(attempt.studentId, records);
    groups.set(attempt.standard, students);
  }
  return [...groups].map(([standard, students]) => {
    const candidates = [...students].map(([studentId, records]) => ({ studentId, ...monthlyCandidate(records) }))
      .filter(candidate => candidate.eligible)
      .sort((a, b) => b.score * a.max - a.score * b.max);
    const best = candidates[0];
    return {
      standard,
      leadingCandidates: best ? candidates.filter(candidate => candidate.score * best.max === best.score * candidate.max) : [],
      automaticSettlement: false as const,
    };
  }).sort((a, b) => a.standard - b.standard);
}

export const APPROVED_REWARD_POLICY = {
  policyVersion: '2.0',
  approvedOn: '2026-12-07',
  mediumRewardPool: 'COMBINED',
  monthlyParticipationMode: 'ALL_REQUIRED_PAID_TESTS',
  requiredParticipationPercent: 100,
  negativeMarking: false,
  correctAnswerMarks: 1,
  incorrectAnswerMarks: 0,
  unansweredAnswerMarks: 0,
  questionsPerTest: POLICY.questions,
  testDurationSeconds: POLICY.minutes * 60,
  cashThresholdPercent: 80,
  cashThresholdOperator: 'STRICTLY_GREATER_THAN',
  monthlyRankingScope: 'STANDARD',
  monthlyTieBreaker: 'LOWEST_TOTAL_TEST_DURATION',
  perTestRewardPoolPaise: POLICY.prizesPaise.reduce((total, prize) => total + prize, 0),
  monthlyRewardPaise: POLICY.monthlyRewardPaise,
  maxMonthlyTopperBudgetPaise: 1_400_000,
  maxAnnualTopperBudgetPaise: 14_000_000,
  timeZone: 'Asia/Kolkata',
} as const;
