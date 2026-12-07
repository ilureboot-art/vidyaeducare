# Vidya Educare Phase 4 engineering report

Baseline: 0718273cdbddcfe88e9f7438ff88614850855fed. Development targets
the existing app and named Firestore database. There were no production
reads, data changes, scheduler changes or deployments.

## Integrated modules and APIs

| Area | Implementation |
| --- | --- |
| QuizClash | POST /api/admin/quiz-clash/secure creates a scheduled event with a private validated bilingual set and explicit start/end. POST /api/quiz-clash creates owned enrollments and server attempts, calculates scores and uses transactional revisions. GET /api/quiz-clash/standings projects scores without other students' identifiers. Direct score writes are denied. Historical standings remain available. Legacy events with public answer sets require recreation with genuinely private material. Keep ENABLE_SECURE_QUIZCLASH_PRO disabled pending payout and refund review. |
| Question repair | Question Bank links to the bilingual repair UI. POST /api/admin/question-bank/repair previews normalized options and answer labels, detects duplicates and conflicting keys, and creates a separate immutable approved revision. Rollback archives a revision without changing its source. Marathi and English remain paired for Semi-English review. A human still needs to review academic correctness and translations. |
| AI access | POST /api/ai/usage reports current allowance. Doubt, Notes, and academic question generation pass through persisted request reservations before calling the provider. Revoked ID tokens, invalid accounts and expired entitlements are handled server-side. The existing five-request trial is retained per tool. Paid, global and trial network limits are used only if configured. Guest counters are scoped to a browser cookie, so they cannot identify a person across devices. |
| Legacy UTR | POST /api/admin/payments/utr-migration previews a 100-document page and applies only an unchanged conflict-free page in an explicitly enabled local emulator. Uses the existing hashed incoming claim namespace and records created claim IDs in the audit manifest. The deposit fallback remains active unless the migration is complete and ENABLE_INDEXED_UTR_LOOKUP is set. |
| Legacy expiry | POST /api/admin/schedule/expiry-backfill previews a bounded page of missing queue entries, validates saved answers and the 900-second window, and creates revision-tagged queue entries in the emulator. The original attempt is preserved. |
| Academic performance | GET /api/admin/schedule/performance-v2 returns the most recent 500 records as aggregate buckets or an authorized CSV. Student filtering is supported. The UI reports truncation. Standard, medium, subject, access, time, and topic coverage depend on available data. The report projects academic aggregates without wallets, scores tied to cash, or answer keys. |
| Monthly Topper | POST /api/admin/reward-eligibility/monthly-settle-v2 requires an approved closed-month ranking revision, unique eligible candidate and emulator release flag. A month/standard settlement ID protects wallet credits and complimentary student access from replay. The complimentary period is 30 days, and assessments begun within that window do not qualify for cash. Keep production settlement disabled. |
| Scheduler | POST /api/internal/assessment-expiry verifies a signed Google OIDC token, target audience, and pinned service account subject. It is disabled by default, uses the existing 50-item worker, logs counts and returns a retryable failure response. Configuration template: ops/assessment-scheduler.example.yaml. |
| Curriculum | The Question Bank page links to CSV and JSON templates under public/templates. They contain blank fields only. Import support remains Standards 4–10, three mediums, parent subject, chapter, optional topic and concept mapping, official URL and page references, and 20×25 publication validation. A verified curriculum data import is an academic task. |

## Firestore, rules and index

New private paths include quizClashPrivateSets, quizClashAttempts,
quizClashEnrollments, aiUsageCounters, aiUsageRequests, questionRepairVersions,
paymentMigrations, assessmentMonthlySettlementsV2 and assessmentMonthlyAccessV2.
Existing wallets, transaction claims, audit logs and results retain their
financial roles. Client writes to QuizClash results and reserved V2 ledger
IDs are rejected. Results access is restricted to the owner or authorized
administrator. The student report adds a composite studentId/scheduledAt
index for academicResultsV2. Merge that declaration with any existing
production index inventory before deploying rules or indexes.

## Synthetic dry runs and rollback

Use scripts/phase4-backfill-local.mjs against a loopback app and emulator.
The default mode previews a bounded page. The apply invocation requires the
exact preview fingerprint. The server requires an explicit emulator flag.
The synthetic test detects duplicate UTRs, refuses applying the conflicting
page, and verifies a clean apply/retry produces one claim. It identifies a
missing expiry queue row, refuses the disabled write, creates it after
local approval and rejects a stale revision with no duplicate.

Disable ENABLE_INDEXED_UTR_LOOKUP before reviewing UTR rollback. Remove only
unchanged claims listed in the approved migration audit and restore the
matching cursor state, preserving the original deposits. For expiry rollback,
remove only unprocessed entries tagged with the specific backfill revision.
Preserve completed results. Financial corrections require reviewed
compensating ledger entries. Archive a repair revision to roll it back.

## Scheduler preparation and release gates

After explicit approval, configure a dedicated Cloud Scheduler service
account. Set VIDYA_SCHEDULER_AUDIENCE to the exact configured endpoint
audience, and VIDYA_SCHEDULER_SUBJECT to the service account's unique numeric
ID. Create the job paused, validate its OIDC identity and alerting, and only
then set ENABLE_VIDYA_EXPIRY_SCHEDULER=1 and resume the job. Roll back by
pausing the job and disabling the flag. No job is installed by this branch.
Reference: https://docs.cloud.google.com/scheduler/docs/http-target-auth

The template proposes five-minute ticks, about 8,640 scheduled calls per
30-day month before retries. Budget for the configured job, request compute,
Firestore reads, and per-attempt finalization transactions. The baseline batch
processes at most 50 attempts per tick. Watch queue age, failed batches and
repeated 503 responses. Tune cadence and handle malformed entries before
enabling automated processing in production.

- [ ] Audit live data/index inventory and rehearse reviewed backfills.
- [ ] Review/resolve UTR conflicts and verify every ledger page before
  enabling indexed-only lookup.
- [ ] Approve cross-medium ranking, participation, tie policy and
  Monthly Topper production payout/renewal semantics.
- [ ] Recreate eligible legacy QuizClash events with private questions;
  approve paid tournament prizes, settlement and cancellation/refunds.
- [ ] Obtain verified curriculum and approve missing historical metadata.
- [ ] Validate production scheduler identity, cadence, monitoring and budget.
- [ ] Verify production authorization and navigation end to end in staging.

## Verification

npm ci, npm run typecheck, npm test and npm run build passed. The regular
Vitest run passed 149 tests. All 22 opt-in Firestore emulator tests passed
across the default-profile and separate wallet runs, including the named
database release gates. The production build generated 108 static pages.
The npm and build warnings remain visible in execution output.
