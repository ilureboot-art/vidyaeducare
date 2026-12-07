# Vidya Educare Phase 3 development report

Baseline: 3e111b8afd0c7680e211caf11f27ddcbcbbaeba8. The application
continues to use Firebase project vidyaeducare and the named database
vidyaeducaredatabase. This increment preserves the Phase 1 and 2 paths.

## Integrated changes

| Area | Source and behavior |
| --- | --- |
| Per-test settlement | src/lib/assessment-settlement-v2.ts and GET/POST /api/admin/reward-eligibility/settle-v2. The preview derives ranking directly from finalized attempts with verified paid evidence and more than 80%. It blocks ties affecting the awarded ranks, sibling curriculum variants and unfinished attempts. The finance admin must submit the current server preview revision. The write endpoint requires a loopback emulator and explicit local feature flag. |
| Wallet and AI grants | The same transaction commits the canonical board/year/standard/subject/slot settlement, wallet credits, immutable transaction entries, entitlement records and audit event. It preserves reserved funds and extends each existing tool expiry from the later of current expiry and settlement time, using the existing 30-day convention. |
| Monthly review | GET/POST /api/admin/reward-eligibility/monthly-v2 previews or records a deterministic revision of standard-wise rankings. Review requires a closed IST month and finalized attempts, and produces no cash or entitlement grant. |
| Unattended expiry | src/lib/assessment-finalization-v2.ts shares the exact scoring transaction with the browser path. POST /api/admin/schedule/expire-v2 processes up to 50 queued attempts and retains failures for retries. scripts/assessment-expiry-local.mjs is a local scheduler tick. No scheduler is installed or deployed. New attempts enqueue atomically. Legacy attempts require the queue backfill identified by the preview. |
| Reports | src/lib/assessment-performance-v2.ts and the MockArena V2 hub show subject, access category, month, year, chapter, topic and concept totals where metadata exists. Concept feedback uses 80% and 50% display bands. Summary scores are separate from assessment answer keys. Granular data appears after the assessment window closes. |
| Withdrawal | Selected the cancellation code and emulator tests from PR #30. The owner can cancel a pending reserved withdrawal. The wallet release, transaction status, audit event and notification commit atomically. |
| Migration preview | GET /api/admin/payments/phase3-migration inventories core collection counts, samples up to 500 attempts and 500 deposits, lists missing expiry queue entries, and groups normalized duplicate UTRs using fingerprints. It runs in a read-only transaction. The admin review page links these Phase 3 operations. |
| Publication | Added a synthetic named-database fixture for 20 slots and 500 questions. This is test data only and does not attest official curriculum content. |

## Firestore and rules

New server-only collections are assessmentExpiryQueueV2,
assessmentRewardSettlementsV2, assessmentRewardGrantsV2 and
assessmentMonthlyReviewsV2. The engine uses the existing wallets,
transactions, aiAccess and adminAuditLogs collections. Clients cannot write
V2 reward transaction IDs or types. Client reads of the new collections
are denied. Current queries use single-field indexes on deadline, testId,
parentSubjectId, and scheduledAt. The review report includes retained
attempts and projected migration candidates only.

## Dry-run scope and rollback

The emulator dry run used synthetic deposits with one normalized duplicate
group and a legacy attempt missing its expiry queue entry. It proposed a queue
row while leaving the queue and UTR registry unchanged. Live data was neither
read nor changed. The dry run is a bounded inventory and must not be used as
proof of production UTR completeness. Future queue rollback may remove
only unchanged entries created by that migration. Financial rollback must
use reviewed compensating entries and preserve the ledger.

## Remaining production readiness gates

- [x] Keep the settlement write path emulator-only in this release.
- [x] Retain automatic Monthly Topper payments disabled.
- [ ] Resolve rank ties, cross-medium comparability, participation and
  the approved Monthly Topper cash and one-month MockArena execution policy.
- [ ] Review runtime use of AI entitlements against PR #29 server quotas
  and complete bilingual question repair.
- [ ] Integrate the PR #28 QuizClash scoring cutover while preserving
  existing tournament functionality.
- [ ] Complete the PR #30 indexed UTR backfill and rollback rehearsal;
  the existing UTR collision protection remains in place.
- [ ] Rehearse a reviewed legacy queue backfill, verify earliest-deadline
  poison-row recovery, and approve scheduler identity and cadence.
- [ ] Verify production migration inventory, catalogue metadata completeness,
  academic admin performance view and rollout feature flags.

## Scheduler evaluation

A future approved deployment can call the shared expiry function from Firebase
Cloud Functions v2 `onSchedule`, backed by Cloud Scheduler. Keep the current
transaction boundary because scheduled invocations may overlap. Size the
batch and cadence against observed turnaround and enable retry monitoring before
release. No production scheduler or service identity was configured.
https://firebase.google.com/docs/functions/schedule-functions

The payout engine conservatively blocks another medium in the same board,
standard and academic year, even when catalogue subject identifiers differ.
This avoids issuing an independent pool while cross-medium mapping is unresolved.

## Verification

- npm ci, npm run typecheck, npm test and npm run build passed.
- Vitest passed 138 tests. All 16 opt-in Firestore emulator tests passed
  across the emulator runs, including the final financial and monthly
  review rerun.
- The production build generated 96 static pages. Existing build warnings
  include dependency tracing and Browserslist data age.
