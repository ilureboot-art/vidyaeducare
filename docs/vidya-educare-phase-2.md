# Vidya Educare Phase 2 development report

Baseline 15b34ed78313302f71eb5037138138e2339c7814. This increment
uses the existing named Firestore database and the existing authorization
layer. It introduces a separate V2 entry point within the existing MockArena
hub and leaves historical tests and results readable by their existing paths.

## Runtime and administration

- `GET /api/mock-test/v2` lists owned SSC students. With a student ID it
  returns eligible standard/medium catalog metadata and completed history.
- `POST /api/mock-test/v2` opens or resumes an attempt and accepts saved
  answer indices or final submissions. The duration is 900 seconds from
  the scheduled start. Expired attempts finalize saved answers on the
  next request. The open browser also submits at expiry. An unattended
  background finalizer remains pending.
- The transaction stores the policy, verified paid evidence, private
  question snapshot and scheduling data. Attempts are keyed by
  student/test. Replay returns the original score. The server scores one
  mark per correct choice and exposes no answer key in assessment responses.
- `POST /api/admin/schedule/curriculum-v2` records an academic admin's
  declaration that a plan and chapter IDs match an official source.
  No verified textbook content is seeded. The declaration is auditable
  and requires human review of the source.
- `POST /api/admin/question-bank/verify-v2` marks a draft verified against
  a curriculum already attested by an academic admin.
- `POST /api/admin/schedule/policy-v2` adds a future access policy version
  scoped by the SSC/year/standard/medium/parent-subject plan identity.
- `POST /api/admin/schedule/publish-v2` requires official curriculum
  attestation, compatible verified questions, all 20 future slots,
  a fixed duration, and 500 unique IDs. It creates immutable private
  assessment snapshots. No publication was executed in production.
- `GET /api/admin/reward-eligibility/monthly-v2?month=YYYY-MM` groups
  completed server-authoritative, paid competitive attempts by standard
  and scheduled month in IST. Lower-scoring attempts contribute to the
  denominator. Tied candidates remain visible and automatic payment is off.

The admin V2 Assessment Review page provides these operations. Student
history includes basic marks, percentages, correct/incorrect/unanswered
counts and duration. Detailed topic/chapter/concept and trend analytics
remain pending.

## Firestore and rollout

New server-owned collections are academicCurriculumV2,
academicSubjectPoliciesV2, academicAssessmentsV2, academicAttemptsV2
and academicResultsV2. Publication links to academicQuestionsV2 and
academicAnnualPlansV2, and verification, policies and publication append
admin audit events. Rules protect new collections from client and master
client reads. Server credentials still control all writes. Student
academic profile fields are updated through the existing server route.
Current lookups use document IDs and single-field indexes.

No production schema scan, migration dry run against real records,
financial settlement or deployment occurred. New collections can coexist
with the existing collection layout. Revert the release commit to remove
new entry points, retaining data already written for audit.

## PR review and remaining release gates

- PR #28 informed the V2 scoring and answer-key separation. Its proposed
  leaderboard write includes attempt output. Keep leaderboard payloads
  explicitly projected and inventory legacy readers before replacing
  existing QuizClash and MockArena scoring.
- PR #29 question repair and persistent AI quotas remain unintegrated.
  Legacy bilingual mappings and effective entitlement states require
  separate validation.
- PR #30 withdrawal cancellation and legacy UTR migration remain
  unintegrated. Require dry-run inventory of duplicate and missing UTRs
  before replacing the legacy conflict check.
- Per-test cash eligibility is recorded separately from competitive
  ranking and uses strictly greater than 80%. Wallet settlement, medium
  pool identity and preservation of AI reward grants are still release
  gates. No automatic cash settlement is enabled.
- Complete detailed performance reporting, unattended expiry, emulator
  publication coverage and curriculum and financial migration rehearsal
  before production rollout.

## Verification for this increment

- npm ci and npm run typecheck passed.
- npm test passed 138 tests. All eight opt-in tests passed in separate
  local Firestore emulator runs, including the V2 attempt transaction
  in the named database and client answer-key denial checks.
- npm run build passed and generated 92 static pages.
- Publication and policy administration were compiled and their
  domain validations tested. No full annual publication fixture was run.
