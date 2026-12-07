# Vidya Educare V2.0 RC2 acceptance

Baseline: `0627d43bb5d61c8b5f9867452872f00d7b5d0771`. The branch
revision containing this manifest is the RC2 candidate. Tested code commit: `bdc101c0e6276443da90348e431b3669690de1ea`. Scope is synthetic
local testing, defensive fixes, and read-only hosting inspection. Full
engineering acceptance remains **PARTIAL**. Production release remains **BLOCKED**.

## Request path

The runner launches Next.js and uses real Auth Emulator tokens and HTTP
requests against the named Firestore emulator. It seeds paid profiles,
purchase evidence, synthetic questions and an event, then creates all
attempts and scores through the application. The runner checks cross-household
and unpaid denial, sanitized questions, autosave, verified scoring,
sequential replay with a changed answer payload, result reads and exactly
one attempt, result and competition entry per student. The Firestore suite
separately verified an overlapping duplicate submission, late answer
rejection and expiry-worker processing. Cloud Scheduler invocation was not tested.

The five cohorts used 1,900 separate learners. The maximum offered
concurrency was 1,000 promises issued together per stage. Actual simultaneous
server execution may be lower due to client, OS and emulator queues.
There were 9,500 measured HTTP requests across the five stages, with
100% success, zero application-level retries, and zero duplicate or missing
records. The two expected authorization denials per cohort are excluded.
Firestore SDK retries and billable operations were not instrumented.
Driver RSS peaked at 305 MiB in the stage-end samples. This excludes server
and Java memory. The measured stages produced 13,300 logical database write
operations including expiry-queue deletes, plus 7,620 fixture writes.
The source paths imply about 59,300 logical reads before integrity counts,
denial probes, index operations and transaction replays. These are modeled
counts rather than emulator billing telemetry.

Run on a fresh local emulator using:

```sh
npx --yes firebase-tools@14.12.0 emulators:exec --only firestore,auth \
  --project demo-vidya-rc2 --config firebase.rc2-emulator.json \
  'GCLOUD_PROJECT=demo-vidya-rc2 node scripts/assessment-request-load.mjs'
```

`RC2_COHORTS` can select a comma-separated subset, capped at 1,000.
The first harness run stalled waiting for a partial BulkWriter batch. The
revised runner flushes before awaiting those writes. All latency rows
are from the successful run. Treat the timings as local measurements.

| Cohort | Stage | Req/s | p50 ms | p95 ms | p99 ms |
| ---: | --- | ---: | ---: | ---: | ---: |
| 50 | start | 65 | 704 | 757 | 759 |
| 50 | save | 197 | 236 | 247 | 248 |
| 50 | submit | 183 | 252 | 265 | 269 |
| 50 | submit-replay | 249 | 184 | 194 | 195 |
| 50 | result | 74 | 643 | 670 | 675 |
| 100 | start | 111 | 739 | 889 | 889 |
| 100 | save | 247 | 354 | 395 | 397 |
| 100 | submit | 116 | 763 | 854 | 857 |
| 100 | submit-replay | 304 | 305 | 323 | 324 |
| 100 | result | 190 | 457 | 518 | 520 |
| 250 | start | 156 | 1478 | 1582 | 1590 |
| 250 | save | 237 | 991 | 1043 | 1046 |
| 250 | submit | 255 | 913 | 964 | 967 |
| 250 | submit-replay | 240 | 965 | 1025 | 1031 |
| 250 | result | 199 | 1089 | 1234 | 1246 |
| 500 | start | 162 | 2883 | 3046 | 3068 |
| 500 | save | 304 | 1537 | 1620 | 1634 |
| 500 | submit | 209 | 2007 | 2324 | 2351 |
| 500 | submit-replay | 281 | 1631 | 1755 | 1762 |
| 500 | result | 157 | 2878 | 3159 | 3179 |
| 1000 | start | 111 | 8566 | 8875 | 8926 |
| 1000 | save | 262 | 3258 | 3741 | 3791 |
| 1000 | submit | 209 | 4376 | 4694 | 4731 |
| 1000 | submit-replay | 212 | 4406 | 4667 | 4683 |
| 1000 | result | 112 | 8102 | 8822 | 8861 |

## Acceptance matrix

| Gate | Status | Evidence and remaining scope |
| --- | --- | --- |
| Assessment HTTP load | PASS | Five levels through 1,000 offered requests per stage. Higher capacity and production latency were not tested. |
| Expiry and duplicate handling | PASS | Firestore emulator checked saved answers, late submission rejection, expiry sweep and overlapping duplicate submission. |
| Ancillary workflows | PARTIAL | Emulator checked contested wallet reservation, withdrawal cancellation, UTR duplicate conflict, paid entitlement and AI quotas with mocked providers. Existing academic-administration and IBA suites ran. Separate ancillary capacity benchmarks and complete enrollment-to-commission execution remain outstanding. |
| Student desktop | PARTIAL | 1440×900 Chromium registration and authenticated session, selection of a seeded Marathi-medium profile, paid denial then verified access, free and paid V2 autosave, submission, score, history and displayed reward exclusion. Profile setup and medium change, participation and qualifying ranking UI remain outstanding. |
| Student mobile | PARTIAL | The same workflow passed at 390×844. The initial desktop harness stopped at a controlled radio input; the corrected click and response check passed on both viewports. |
| Academic-admin desktop and mobile | PARTIAL | Authenticated academic-admin performance preview passed on both viewports. Emulator checked publication validation. Curriculum creation through publication, equivalence approval and roster freeze remain unexecuted in the browser. |
| Finance-admin desktop and mobile | PARTIAL | Authenticated Monthly Topper preview passed on both viewports. Emulator exercised reward replay, historical-score exclusion, wallet reservation, withdrawal cancellation and UTR conflict. Browser settlement, ledger, withdrawal, UTR conflict review and audit history remain open. |
| IBA desktop and mobile | PARTIAL | Authenticated earnings view displayed a synthetic completed enrollment on both viewports. Existing remuneration and lifecycle tests ran. IBA authorization, referral creation and live enrollment-to-commission browser steps remain unexecuted. |
| Migration and rollback | PARTIAL | One coordinated named-emulator rehearsal used key migration, expiry backfill and UTR indexing. Dry runs made zero changes to five migration collections. Duplicate UTRs blocked indexing. After resolving only the synthetic conflict, each tracked collection grew by one. Rollback removed only the added version, checkpoint, UTR claim, migration state and expiry queue entry. Counts returned to baseline and subsequent previews agreed. Historical score, student/medium, subscription, complimentary access and wallet balance/reservation snapshots were equal at document-data level. Audit records were retained. A production backup restore and exhaustive production-shaped field inventory remain open. |
| Security acceptance | PARTIAL | Raw historical leaderboard records now require admin access. Public views get limited standings with response-local aliases and scheduled public test IDs. Emulator regressions checked direct read denial and projection. Legacy, V2, QuizClash and trial authorization and scoring were covered by source review and runtime checks. The trial question fixture was absent from built client static assets. This review does not establish absence of every possible bypass or the state of deployed rules. |
| Synthetic academic import | PASS | CSV and JSON parser and synthetic publication suites ran. Templates were unchanged. |
| Official curriculum audit | BLOCKED | Requires official source mappings and academic sign-off. |
| MCQ content production | BLOCKED | Requires reviewed official content. RC2 fixtures are synthetic and are confined to emulators. |
| Academic equivalence | BLOCKED | Requires independent evidence and academic approval for real published variants. |
| App Hosting readiness | PARTIAL | Read-only console confirmed `studio` in `us-central1`, live rollout `main` at `26daa75` for this repository, automatic rollouts enabled, and zero console environment overrides. The Git repository selector was empty, so active binding remains unverified. Repository configuration uses `maxInstances: 1`, names `GEMINI_API_KEY` as a secret reference, and targets `vidyaeducaredatabase`. Deployed index status, build/runtime service accounts, runtime connectivity and effective secret access remain unverified. |
| Production change authorization | BLOCKED | Separate authorization required. No live deployment, migration, settings update, settlement or scheduler activation occurred. |

## Production cutover, subject to authorization

1. Confirm the signed-off revision, intended source binding and rollout
   controls. Record the live revision and disable automatic rollouts during
   the controlled maintenance window under explicit approval.
2. Verify the named-database backup, recovery identity and a restore in an
   isolated target. Record counts, finance invariants and migration checkpoints.
3. Verify service accounts, secret references and index configuration. Stage
   additive indexes and wait for readiness. Rehearse the dry-run plan and
   resolve blocking conflicts before approving live migration code or execution.
4. Keep scheduler and settlements disabled. Coordinate compatible server
   readers and restrictive rules in a maintenance window. Apply only the
   reviewed additive migrations and compare manifests and invariants. Deploy
   the signed-off app and verify legacy and V2 ownership, score and reward
   behavior, role access and public projection on the deployed revision.
5. Observe error rates, transaction contention and queue lag. Under separate
   approval, verify the scheduler audience and principal, then resume it.
   Enable production settlement only with separate financial authorization
   and independently verified ranking and ledger controls.
6. On a failed privacy, scoring, data or financial invariant, halt rollout,
   expiry and payout actions. Keep restrictive rules, restore a compatible
   application revision, and roll back only migration-owned artifacts without
   references. Preserve historical evidence and use approved compensating
   ledger entries for financial correction.

## Verification record

| Check | Status | Result |
| --- | --- | --- |
| npm ci | PASS | 826 packages installed from the lockfile. |
| npm run typecheck | PASS | TypeScript check completed. |
| npm test | PASS | 155 regular tests passed. 31 opt-in emulator cases were skipped in the regular run. |
| Firestore rules and app emulator | PASS | 188 tests passed including regular tests. The wallet-port case was skipped here and passed separately. |
| Wallet emulator | PASS | 1 test passed, including concurrent reservation, release and no double debit. |
| npm run build | PASS | 115 generated pages. Existing dependency and Browserslist warnings remained. |

An intermediate Firestore run timed out at the 5-second default on the
same-request AI contention test and reported a teardown rejection. The
contention test uses a 20-second emulator timeout on the successful rerun.
Its assertions, including exactly one provider invocation, were retained.
