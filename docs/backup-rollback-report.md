# IPR-01 backup and rollback — BLOCKED

GitHub main comparison base: 19847fea0b6522b93b3149b33d9057346148751f. This is not proof of active Firebase build or a database backup.

Before merge, authorized Firebase operator must verify project vidyaeducare, backend studio, region us-central1, named database vidyaeducaredatabase, active build and source SHA, GitHub binding and rollout settings, environment and secret references, deployed rules/indexes, recoverable backup/export and previous healthy build. Record identifiers and timestamps without secrets. Confirm rollback of both application and rules separately, preserving intervening legitimate financial writes. No backup, restore, rules deployment or rollout executed. Keep PR #31 draft until gates pass.

## Owner-approved revised policy — 2026-12-11
Owner reports one unpaid student and no financial transactions; not independently verified. Defer paid PITR, scheduled backup and one-time export. No destructive migration or student deletion. Preserve existing wallet architecture, APIs, deposit/withdrawal approvals, balance calculation, purchase workflow and transaction history. Other modules may be improved with compatibility tests. Retain source rules and previous healthy application build; verify live rules and rollback controls before cutover. This revision does not certify production deployment or waive remaining technical acceptance gates.

## IBA commission core preservation — owner instruction 2026-12-11
Preserve existing IBA commission calculation, default and individual rate overrides, primary/secondary split configuration, distribution and settlement logic, commission data model, historical snapshots and audit records. Preserve existing authorized admin configuration capabilities. UI, security and bug fixes may proceed only without changing core commission behavior; verify compatibility by regression tests. No new commission policy or rate changes without separate owner approval.


## 2026-12-11 11:37 UTC — verified baseline update
Preflight run 48774693931, job 149947434639, candidate b0fd6344d501129737e2bac02cda3e23dcdc0dab. Actual API logs confirm 100% current traffic to build-2026-12-08-003, READY, source main commit 19847fea0b6522b93b3149b33d9057346148751f; reconciling false. Rollout rollout-2026-12-08-003 SUCCEEDED. Named database rules retrieval and diff completed. Artifact 16517484612 (GitHub-reported SHA256 77435a3267d7de84b2f808e5d9a8737bb92932a89106f19a88caae9cdf9dc050). Database metadata and index list probes both returned HTTP 403 despite overall preflight success. Actual rollback execution not tested; no full database backup, no production mutation. Release remains gated on metadata/index access, compatibility, financial safety and final candidate acceptance. No paid backup enabled.


## Metadata access resolution — 2026-12-11
Preflight #11 (48797003754), job 150024696479, candidate 2927a16997672d82b8b012bef69939015dfcd813: named database REST HTTP 200 and indexes HTTP 200, all preflight steps successful. Acceptance #70 (48797003813), job 150024696104: all configured stages successful. Metadata IAM blocker resolved. Index parity, remaining security gates, actual rollback execution and production rollout are not certified by this result. No production mutation performed.
