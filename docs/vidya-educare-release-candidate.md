# Vidya Educare V2 release candidate

For the subsequent cutover, see [security cutover RC1](vidya-educare-security-cutover-rc1.md).

Branch: feature/vidya-educare-v2-academic-policy. Baseline:
e8a186b26222b687f1b9d3222550440d45e2b7cb. Runtime uses the existing Firebase
project vidyaeducare, named database vidyaeducaredatabase, and App Hosting
backend studio.

## Architecture, data and APIs

The Next.js application continues to use Firebase ID tokens, server-side
role checks and the named Admin SDK database. Assessment results, reward
entries, roster jobs and settlement ledgers are server-owned.

Academic admins start, step, or restart
`POST /api/admin/schedule/monthly-requirements-v2` with month, standard
and action. Batch size is selectable from 1–200. The corresponding GET
returns the checkpoint for a month/standard. The admin review page
has progress, next-page/retry and restart controls. Restart is allowed
only for unfinished pre-month jobs and retains the old generation as audit
evidence. A completed snapshot cannot be restarted.

`assessmentRosterJobsV2/{month}_{standard}` stores the ordered cursor,
server read cutoff, expected query count, page count, eligibility counts
and current checksum. Immutable generation pages hold compact student
rows. Page creation and cursor advancement share one transaction.
Pages read the same historical cutoff, so changes after the cutoff cannot
remove students, add students, or change their frozen eligibility.
`assessmentMonthlyRequirementsV2` is published only at the verified
source count. Ranking validates the page chain, count and student
uniqueness before use. Older inline snapshots remain readable. Later
eligibility or schedule changes still require review.

Combined-event ranking reads every competition entry in document-ID
order, with batches of 200 and an expected count check. It retains six
contenders for the five approved ranks and the boundary tie. The final
payout stores the approval-bound scanned count, ranking digest and immutable
winner list. Existing event IDs, wallet transaction IDs and approved pool
limits remain authoritative. The monthly payout review stores a compact
summary bound to a digest of the full ranking and participation scan.

The existing composite index on academicResultsV2 (studentId, scheduledAt)
remains required for admin performance queries. Cursor scans use built-in
single-field indexes, including academic.standard and eventId, and the
document ID tie-break. Merge the manifest with the live index inventory
before any future deployment.

## Academic import

Use the blank CSV and JSON templates in public/templates. Each question
records medium, chapter ID, optional topic ID, concept ID, options,
zero-based correct choice, explanation, difficulty and official source
URL/page. Scope stable chapter IDs by textbook part and map each to its
parent subject and approved learning outcomes in the academic source
inventory. The admin curriculum record verifies chapter IDs and the
source. The equivalence approval records supporting evidence for equivalent
learning outcomes and difficulty. Structured independent textbook-part and
learning-outcome catalogue imports are still pending.

Run a dry run against a local authenticated instance with an Academic Admin
token. Keep the token in the local environment.

```sh
curl --fail-with-body --request POST \
  --header "Authorization: Bearer ${VIDYA_LOCAL_ADMIN_TOKEN}" \
  --data-binary @questions.csv \
  'http://127.0.0.1:3000/api/admin/question-bank/import-v2?format=csv'
```

Use format=json for JSON. Without commit=1 the endpoint only validates
and previews up to 100 questions. Validate distinct chapter and concept
references before Academic Admin confirmation. Draft import, academic
verification, annual plan publication and equivalence approval are separate
steps. Publish only complete 20-slot plans with 25 distinct questions per
slot and 500 unique questions total. No official content was manufactured.

## Security review and Phase 4 disposition

| Module | Classification and observed evidence |
| --- | --- |
| QuizClash V2 | Implemented and verified by the named-database server-scoring test. Paid tournaments require prize/refund approval. Historical public question sets require a separate cutover. |
| Bilingual repair | Implemented and verified by format tests. Admin review, private revisions and archival are in code. Content equivalence remains an academic review. |
| AI Doubt Solver and Notes quotas | Implemented and verified through shared transactional provider reservation, revoked-login, entitlement and contention tests. Production limits depend on approved configuration, and guest identity is cookie-scoped. |
| Withdrawal cancellation | Implemented and verified through reservation release, ownership and idempotency tests. |
| Indexed UTR backfill | Implemented and verified with synthetic conflict and retry tests. Awaiting reviewed production inventory, resolution of real conflicts and configuration. |
| Legacy expiry queue backfill | Implemented and verified with synthetic dry-run and write-gating tests. Awaiting production migration authorization. |
| Academic-admin performance | Implemented with role-checked JSON and CSV. The last-500-record view is documented, with staging export acceptance pending. |
| Monthly Topper settlement | Implemented and verified in the emulator. Awaiting production authorization and real academic equivalence approval. |
| Scheduler | Implemented but awaiting production configuration. Repository endpoint validates OIDC and the supplied account subject, with the release flag off. A live authenticated scheduler invocation was not tested. |
| Academic content | Blocked by verified textbook inventory and qualification evidence. |

Code review covered token revocation, Academic and Finance permissions,
Firestore and Storage rules, student privacy, private V2 keys, ledger
transactions, subscription evidence, AI quota limits, input validation,
idempotency, secret references, and audit logging. The rules now prevent
self-edits of account status, restrict legacy assessment results to their
owner or authorized admins, and require zero reserved balance on
client-created wallets. The emulator verifies the corresponding denies.
Storage client rules default to deny. Live IAM, secret configuration,
and signed URL policy were outside this repository review.

Legacy public testSets and client-authored legacy scores remain a release
blocker. The V2 payout paths use private assessments and server results.
Do not trust legacy score documents for a financial decision. A separate
legacy player/catalogue and public-question cutover is required. General
per-user API abuse rate limits and production identity/role verification
need staging acceptance.

## Runtime variables, deployment and recovery

- Firebase identity and project: NEXT_PUBLIC_FIREBASE_PROJECT_ID or
  FIREBASE_PROJECT_ID, existing public client configuration and runtime ADC.
- Local tests: FIRESTORE_EMULATOR_HOST, RUN_PROFILE_RULES_EMULATOR,
  RUN_WALLET_EMULATOR, RUN_RELEASE_LOAD.
- Financial and migration features: ENABLE_V2_SETTLEMENT_EMULATOR,
  ENABLE_V2_MIGRATIONS_EMULATOR, ENABLE_INDEXED_UTR_LOOKUP and
  ENABLE_SECURE_QUIZCLASH_PRO. Keep production-affecting options disabled
  pending authorization. Existing payout writes are emulator-gated.
- Scheduler: ENABLE_VIDYA_EXPIRY_SCHEDULER, VIDYA_SCHEDULER_AUDIENCE and
  VIDYA_SCHEDULER_SUBJECT. Use ops/assessment-scheduler.example.yaml
  only after release approval. Keep the scheduler paused.
- AI provider credentials belong in Secret Manager. Audit the deployment
  identity and access before rollout. Avoid committing environment files.

The earlier read-only Firebase console inspection found backend studio in
us-central1 and no connected GitHub account/repository or live branch.
This release did not recheck the live console. Before a separately
authorized release, connect the existing repository through Firebase App
Hosting with the appropriate GitHub repository installation permissions,
select the approved rollout branch, and review automatic rollout settings.
See https://firebase.google.com/docs/app-hosting/rollouts.

Before deployment, complete staging role-based UAT, reconcile migration
inventories and UTR conflicts, record the deployed revision, and verify
a named-database backup and restore in a separate recovery environment.
Keep test and live credentials separate. Generate a reviewed migration
dry run using scripts/phase4-backfill-local.mjs before any live job.
Pause scheduler and payout gates before rollback. Revert the code/rules
with a validated compatible revision and retain roster and financial
evidence. Remedy financial mistakes with reviewed compensating entries.

## Acceptance and scale boundaries

The test suites exercise registration/activation ownership, paid and free
assessments, answer submission and deadline finalization, academic draft
validation and full annual publication, equivalence, roster freeze,
Monthly Topper, withdrawal, and AI quota contention. These checks do not
constitute one complete browser UAT across student, academic admin, finance
and IBA roles. Complete browser UAT and workload benchmarks for auth,
autosave, expiry, monthly ranking, full paid rosters, AI quotas and IBA
are outstanding. The paid-cohort ranking still revalidates all results
in a Firestore transaction, so transaction duration and response size
require staging measurement. Pinned reads have a backend retention window.
Retry a recoverable error from the checkpoint. Restart an unfinished freeze
at a fresh cutoff if the old timestamp has expired.

## Local load evidence

Firestore Emulator 1.22.0 and the named demo database were used. The
Vitest process RSS includes previous cases in the same worker. Timings
include concurrent suite activity and have no production capacity guarantee.

| Synthetic roster | Pages | Freeze | Page p95 | Test process RSS | Failed freezes |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 200 | 1 | 0.776 s | 319 ms | 113 MiB | 0 |
| 201 | 2 | 2.942 s | 2,813 ms | 117 MiB | 0 |
| 1,000 | 5 | 0.423 s | 118 ms | 145 MiB | 0 |
| 5,000 | 25 | 4.531 s | 344 ms | 231 MiB | 0 |
| 10,000 | 50 | 11.131 s | 291 ms | 286 MiB | 0 |

The 201-student case deliberately ran two workers and moved one student and
created another after the cutoff. The 10,000-student case revalidated all
participants in 12.203 s. That corpus had no paid result history. A separate
combined-event preview processed 1,004 entries in 0.995 s at 136 MiB RSS,
about 1,009 entries/s, then exercised simultaneous settlement requests
through both medium versions. A large fully paid monthly scoring cohort
and production-level SLO remain unverified.

Conservative operation estimate for one successful roster freeze is about
4N reads for active students (profile, entitlement, parent and reward access),
up to one extra unique purchase read per paid student, plus two job reads
per page, schedule/approval reads and count-index billing. The process writes
two documents per nonempty page and three fixed documents (job, final header
and audit). A 10,000-person unpaid sample therefore models about 40,100
direct reads and 103 writes, before schedule, count, verification reads or
retry charges. At illustrative rates of USD 0.03/100,000 reads and
USD 0.09/100,000 writes, those direct operations cost about USD 0.0121 per
freeze. A ranking preview adds about 2N direct reads plus its fixed lookups.
The estimates exclude storage, index reads, network, emulator fixture setup,
free tiers and unverified regional rates. See https://cloud.google.com/firestore/pricing.

Reproduce with the existing named demo emulator config and
`RUN_PROFILE_RULES_EMULATOR=1 RUN_RELEASE_LOAD=1 npm test -- src/lib/release-roster.emulator.test.ts src/lib/phase3.emulator.test.ts`.

## Release manifest and verification

The tested revision includes the roster API/UI and checkpoint schema,
paginated payout preview, Firestore permissions, emulator regression and
load fixtures, and this runbook. No new production feature flags were
enabled. The candidate is suitable for further staging validation.

- npm ci, npm run typecheck, npm test and npm run build passed.
- 153 regular tests passed and the build generated 112 static pages.
- The final profile/load emulator run passed all 29 tests. The separate
  wallet emulator run passed one test. The initial loaded run exposed an
  ordering issue in a synthetic migration fixture. Its isolated rerun and
  the final full rerun passed after making the fixture deterministic.
- The final 10,000-record rerun froze in 9.954 s and revalidated in 9.423 s,
  at 301 MiB test-process RSS. The table above records the preceding
  measured run and shows normal timing variation.
- Unfinished release gates include staging UAT and workload coverage,
  paid cohort limits, legacy score/key cutover, verified academic content,
  deployment approval, and scheduler/finance rollout authorization.
