# Approved academic assessment and reward policy 2.0

**Approved 07 December 2026**

This document supersedes unresolved reward-policy placeholders in the earlier
implementation reports. The implementation starts from development commit
b6e434e2d68e229e27e81b43ca9acf84f24b9c27.

## Assessment and rewards

| Rule | Approved value |
| --- | --- |
| Academic cycle | June–March, Asia/Kolkata |
| Parent subject allocation | Two tests per month and 20 per academic year |
| Assessment | 25 questions, maximum 25 marks, 900 seconds |
| Marking | Correct 1, incorrect 0, unanswered 0 |
| Cash threshold | Strictly greater than 80%, so 20/25 fails and 21/25 passes the score threshold |
| Cash eligibility | Verified paid subscription, paid subject, valid live server-scored entry and verified final rank |
| Exclusions | Free subjects, practice, trials, complimentary and reward-free access |
| Per-test pool | 75,000 paise maximum across Marathi, English and Semi-English. Ranks 1–5 receive 25,000, 20,000, 15,000, 10,000 and 5,000 paise |
| Per-test AI benefits | One month of Doubt Solver for ranks 1–5 and one month of Notes Generator for ranks 1–3 |
| Monthly Topper | One winner per SSC academic year, academic month and Standard 4–10 |
| Monthly reward | 200,000 paise and 30 days of complimentary MockArena, with no independent cash qualification |
| Monthly budget | Up to 1,400,000 paise per academic month and 14,000,000 paise per academic year |

Unused per-test prizes remain unallocated. Ties affecting a per-test prize
remain blocked because this approval supplies a tie-break only for the monthly
ranking. Monthly ranking compares exact earned marks divided by exact maximum
marks, then lower total server-recorded milliseconds. A tie on both criteria
stays unresolved. An expired assessment stops accumulating time at its
deadline, regardless of processing delays.

## Workflow and compatibility

1. Publish assessments through the existing annual workflow. Each published
   assessment carries policy 2.0 and a canonical annual competition identifier.
2. An academic admin attests comparable learning outcomes and difficulty and
   records supporting evidence. The approval verifies the official curriculum
   references and question status recorded in Firestore, the same board, year,
   standard, subject, sequence, live window, maximum marks and duration, and
   coverage of all published variants of that shared parent subject. Equal
   live windows prevent a variant from extending the common competition.
   A single approved variant remains valid where no equivalent second variant
   exists. Curriculum content and statements of equivalence require human
   verification. This code does not certify educational content on its own.
3. A paid competitive entry reserves one student/event record transactionally
   before showing questions. Unapproved events may be attempted for academic
   assessment and cannot qualify for cash. A later medium change cannot
   obtain a second verified competition entry. The event hash uses the
   original annual slot key to protect historical settlements from replay.
4. Before an academic month opens, freeze the published schedule and eligible
   roster per standard from server records. Only approved, live-eligible,
   scheduled paid tests become required. After finalization, all required
   tests must be present and valid. Low scores count in both numerator and
   denominator. A missed test yields zero eligibility even when the remaining
   percentage is high. Pending tests are identified separately.
5. For monthly review the roster, entitlements, activity and published
   schedule are rechecked. Missing snapshots, new paid enrolments, changes
   of medium, entitlement or schedule, reward-free overlaps, integrity
   problems, and incomparable required event sets are flagged for review.
   An entitlement that may start or end mid-month is not silently treated
   as full-month eligibility. Existing result documents are never recomputed
   or rewritten. Historical review records can be read for audit, but new
   payment requires an approved policy-2.0 snapshot. Settled ledger entries
   remain replay-protected.
6. Finance previews the combined event or monthly rankings, records the
   revision and uses the existing emulator-only approval routes. Wallet,
   ledger and AI or MockArena entitlement grants commit atomically. Existing
   non-paid entitlement behavior remains in effect during the reward period.

## Source, schema and routes

- Policy, identity and marking: `src/lib/academic-policy-v2.ts`,
  `src/lib/assessment-competition-v2.ts`, `src/lib/assessment-v2.ts`,
  `src/lib/assessment-finalization-v2.ts`.
- Competition and monthly payment:
  `src/lib/assessment-settlement-v2.ts`, `src/lib/monthly-participation-v2.ts`,
  `src/lib/monthly-settlement-v2.ts`.
- New academic-admin APIs:
  `POST /api/admin/schedule/equivalence-v2` and
  `POST /api/admin/schedule/monthly-requirements-v2`.
- Updated finance and assessment APIs:
  `/api/admin/reward-eligibility/settle-v2`,
  `/api/admin/reward-eligibility/monthly-v2`,
  `/api/admin/reward-eligibility/monthly-settle-v2` and
  `/api/mock-test/v2`. Student reports use
  `GET /api/mock-test/v2/participation` and
  `GET /api/mock-test/v2/leaderboard`, with ownership or anonymized projection.
- New private collections: `assessmentCompetitionEventsV2`,
  `assessmentCompetitionEntriesV2`, and `assessmentMonthlyRequirementsV2`.
  The event stores immutable variant revisions and evidence. Entries store the
  event, student, variant, and approval revision. Requirements store the
  month, standard, roster, verified event requirements, and schedule hash.
  Existing attempt/result records add competition ID, paid access policy
  version, marking policy and server duration. Existing settlements gain
  policy and ranking evidence without changing their deterministic ledger
  keys. Queries use existing single-field indexes; new collections are
  excluded from client reads including the master-client override.

## Release gates

- Production settlement and scheduling stay disabled. No live changes,
  migrations, rollout or deployment are authorized by this increment.
- Publish real academic content and capture approved equivalence evidence and
  pre-month roster snapshots before expecting payout eligibility.
- The roster uses checkpointed pages of up to 200 records, with a pinned
  eligibility cutoff and completion verification. Review the release candidate
  report for measured limits and staged production prerequisites.
- Real enrolment, subscription, reschedule, cancellation, medium-change,
  or same-score/same-time exceptions remain subject to authorized review.
- Use audited compensating ledger entries for any financial rollback.
  Do not delete credits, eligibility evidence or previously paid settlements.

## Verification

npm ci, npm run typecheck, npm test and npm run build passed. Vitest ran
153 regular tests successfully. All 24 opt-in Firestore emulator tests passed
across the profile and wallet runs. The build generated 112 static pages.
Synthetic fixtures verified combined payouts and AI grant replay, student
event-entry deduplication across mediums, exact score and duration ordering,
a missed required test, lower-score inclusion, monthly wallet credit and a
30-day reward-free grant. No financial test used production balances.
