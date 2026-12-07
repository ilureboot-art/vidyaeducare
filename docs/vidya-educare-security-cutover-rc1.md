# Vidya Educare V2.0 security cutover RC1

Tested cutover code commit: `e4998d95b246730273ef81577bc0727e50590429`.

Baseline commit: `5600df5d8684b1fdb4a7ae2de2a7e8be77266ac8`. The reviewed source
is the cutover code commit above. Production acceptance remains
pending. See the [release candidate architecture](vidya-educare-release-candidate.md),
[approved policy](approved-academic-reward-policy-v2.md), and
[phase 4 runbook](vidya-educare-phase-4.md) for the underlying schema, APIs,
Firebase indexes, scheduler deployment and rollback, and release flags.

## Runtime and schema

| Surface | Cutover |
| --- | --- |
| `POST /api/mock-test` | Authenticated start, autosave, submit and review. The server looks up ownership, schedule and entitlement, takes a validated question snapshot, and calculates the score from validated option indices. Revision and deadline checks protect writes. A transaction creates the result and finalizes the attempt once. Review requires a completed attempt and a closed scheduled live window. |
| `mockTestAttempts` | Private attempt snapshots, selections, revision, timestamps and status. |
| `legacyMockQuestionVersions` | Private immutable SHA-256 versions of normalized legacy questions, including a sanitized presentation projection and the server's scoring data. Legacy authoring remains on academic-admin-only `testSets`. |
| `testResults` and `leaderboard` | Historical records retained. Client writes are disabled. New server-scored legacy results have no competitive or financial eligibility. The legacy finance UI and eligibility API retain historical review. Academic V2 remains the settlement path. |
| `GET /api/quiz-clash/catalog` | Current secure tournament summaries via explicit field projection. Raw historical tournament documents require configuration-admin access. Existing QuizClash play uses private sets and server scoring. |
| `GET/POST /api/mock-test/trial` | Existing public trial loads question prompts/options and submits option indices. The server returns the score without keys. The trial is a repeatable demo and produces no financial or persisted result. |
| `POST /api/admin/question-bank/legacy-key-migration` | Academic-admin authorization. The endpoint requires a demo project and loopback Firestore emulator. The apply action additionally requires `ENABLE_V2_MIGRATIONS_EMULATOR=1` and a matching page revision. |
| `legacyKeyMigrationPages` | Private audit checkpoints record the applied revision, actor, next cursor and IDs created by the migration. No new composite index is needed for the document-ID scans. |

Approved V2 marking, duration, combined prize pool, Monthly Topper
participation, tie handling and entitlements follow Policy 2.0. Keep
`ENABLE_V2_SETTLEMENT_EMULATOR`, `ENABLE_V2_MIGRATIONS_EMULATOR`,
`ENABLE_SECURE_QUIZCLASH_PRO` and `ENABLE_VIDYA_EXPIRY_SCHEDULER` disabled in production
until the respective release gates and approvals are met.

## Rehearsal and rollback

1. Run the existing emulator tests for the key migration and assessment, UTR
   and expiry backfill. With a local demo app, run `node scripts/phase4-backfill-local.mjs keys`
   to preview the first page. To advance a preview cursor, POST
   `{"action":"preview","cursor":"<previous nextCursor>"}` to the same migration endpoint.
2. Review counts, proposed version IDs and per-record conflicts. The preview
   carries no question text or keys. Apply the reviewed revision to the same
   cursor. Reuse its checkpoint after a retry. Inspect conflicts individually.
3. The migration copies normalized versions and preserves original documents.
   The runtime can create a missing valid version on first use. Preserve the
   additive versions and attempts on rollback. In a demo rehearsal, checkpoint
   `createdVersionIds` identify created documents for cleanup after confirming
   no attempt references them. Preserve them whenever a reference exists.
4. A production cutover requires a read-only field-shape inventory, review of questions with previously distributed keys, approved
   sanitized rehearsal, Firestore backup and tested restore. Deploy compatible
   rules and server readers as one coordinated release. If rollback is needed,
   retain the private-key and server-only score rules and temporarily close
   legacy practice while restoring a compatible application version.

## Studio read-only check

The Firebase Console shows backend `studio` in `us-central1` with a successful
live release from `ilureboot-art/vidyaeducare`, commit `26daa75` on `main`.
Git settings list account `ilureboot-art`, the app root as `/`, and an empty
repository selector. The Rollouts tab separately reports live branch `main`
and automatic rollouts enabled. The Environment tab shows no overrides.
Reconcile the Git installation and active repository binding before changing
rollout settings. The development branch is outside the observed rollout
branch. This branch's `apphosting.yaml` sets `maxInstances: 1` and references
`GEMINI_API_KEY` in Secret Manager. Runtime access to that secret, service
account IAM, applied indexes, and scheduler identity require separate
verification. The code and the Firebase configuration target
`vidyaeducaredatabase`. See the [official rollout guidance](https://firebase.google.com/docs/app-hosting/rollouts).

## Academic import readiness

Use the [CSV](../public/templates/balbharati-questions.csv) or
[JSON](../public/templates/balbharati-questions.json) draft template. Scope each
upload to the matching verified board, year, Standard 4–10, medium,
and parent subject curriculum. Associate textbook parts, chapters, topics,
concepts, and official Balbharati references in the curriculum record. Each
question supplies four distinct options, a zero-based answer index, an
explanation, and its source URL and page. Validate with
`npm test -- src/lib/question-import-v2.test.ts` and the publication emulator
suite, then use the admin import preview before committing a draft. Review
and approve the curriculum equivalence separately. Publication enforces
20 slots, 25 questions per test and 500 unique annual questions per variant.
Both downloaded templates parsed matching synthetic drafts for all three media in local checks. Official source mapping and academic review still gate content publication.

## Verification and capacity

- Regular suite: 155 passed with 29 emulator-only cases skipped. Full
  Firestore rules/app suite with roster load enabled: 186 passed and one
  wallet test skipped due to its different port. That wallet test passed
  separately on its isolated wallet emulator. The full run also rechecked
  10,000 roster-only records, including 50 pages and a 9.0 second ranking
  scan. Roster-only measurements do not describe a paid cohort.
- Cutover rehearsal: the key migration preview identified one valid set
  and one duplicate-question conflict. It exposed no keys, applied one
  private version, and replayed the checkpoint without duplicating it.
  The same suite rejected another parent and created one immutable score
  under concurrent requests. The production-mode build generated 115 static pages. A scan of built client assets found no trial question fixture. Named emulator suites also exercised existing
  UTR duplicate detection, expiry backfill, settlement and AI quota cases.
- Paid benchmark fixtures use two paid parent subjects, three mediums per
  subject, 120 published variant assessments across the two annual plans
  per medium, and four required competitions in June. Per student the
  benchmark writes one account, one profile, one subscription purchase,
  one entitlement, one wallet, four finalized attempts with saved choices,
  four results, and four combined-medium entries. The test times roster
  freeze, roster revalidation plus monthly calculation, one combined
  ranking, one test settlement and one monthly settlement. It seeds the
  finalized attempts directly, so the timing excludes assessment start,
  autosave, expiry and submission request load.
- To reproduce a cohort, start the isolated rules emulator and run
  `RUN_PROFILE_RULES_EMULATOR=1 RUN_PAID_COHORT_LOAD=1 PAID_COHORT_SIZE=200 FIRESTORE_EMULATOR_HOST=127.0.0.1:9081 npm test -- src/lib/approved-reward-policy.emulator.test.ts`.
  Set the size to 200, 1000, 5000 or 10000 and use a fresh emulator per run.

| Paid cohort | Fixture writes | Freeze | Freeze page p50 / p95 / p99 | Monthly calculation plus revalidation | Combined ranking | Test / monthly settlement | RSS at completion |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 200 | 3,400 | 308 ms | 117 / 117 / 117 ms | 359 ms | 120 ms | 135 / 902 ms | 239 MiB |
| 1,000 | 17,000 | 870 ms | 120 / 132 / 132 ms | 1,790 ms | 681 ms | 530 / 1,893 ms | 351 MiB |
| 5,000 | 85,000 | 3,922 ms | 128 / 222 / 239 ms | 5,221 ms | 13,478 ms | 14,108 / 10,780 ms | 375 MiB |
| 10,000 | 170,000 | 13,918 ms | 217 / 511 / 658 ms | 12,410 ms | 52,404 ms | 47,904 / 26,955 ms | 379 MiB |

Each listed run reported zero fixture write failures or retries. The 200
1,000, 5,000 and 10,000 cohort runs measured 648, 1,149, 1,275 and 719 roster
students/second, and 557, 559, 958 and 806 monthly-ranking students/second,
respectively. Fixture seeding took 6.0, 33.9, 173.2 and 333.2 seconds,
respectively. The 10,000 run included 40,000 saved and finalized attempt
fixtures, 40,000 result documents and 40,000 competition entries. A single page's
percentiles all equal that page's duration. RSS is a Node process sample
and excludes Firestore Java memory. Index reads, retry billing and peak
memory were not instrumented. A rough model for the measured workflows is
about 36 document reads/student and 17 fixture writes/student, plus shared
metadata, index operations, job checkpoints and wallet settlement writes.
Using the illustrative regional Standard rates of USD 0.03/100,000 reads
and USD 0.09/100,000 writes, the modeled read and fixture-write costs are
approximately USD 0.0052 at 200, USD 0.026 at 1,000, USD 0.131 at 5,000 and USD 0.261 at
10,000, before excluded operations and free quota. See
[Firestore pricing](https://cloud.google.com/firestore/pricing). Emulator
results do not establish production capacity. The monthly view and
settlement still revalidate their inputs in a single Firestore transaction.
The 52.4 second combined ranking at 10,000 entries requires staging timeout
and concurrency validation before production financial activation. The first
5,000-student run lost its emulator process (SIGKILL, then connection refused
during combined ranking). The sequential retry passed. An initial local build
worker was also killed during overlapping load runs. The final build passed.

## Release gates

| Scope | Status |
| --- | --- |
| Legacy MockArena and trial cutover | Private keys and authoritative scoring verified in targeted tests. Historical scores remain viewable. |
| QuizClash | Secure scoring verified in the local suite. No paid tournament or production settlement run. |
| Assessment V2 and settlement | Emulator functional coverage passed. Full assessment API load and authenticated browser journeys remain release gates. |
| Ancillary workflows | Functional unit/emulator coverage exists for AI quotas, entitlement, wallet reservation, withdrawal, UTR and education IBA. Requested per-workload load measurements remain open. |
| Migration | Legacy key, UTR and expiry cases rehearsed using synthetic fixtures. A unified sanitized production-shaped inventory, verified rollback rehearsal and production cutover approval remain open. |
| Browser | Chromium rendered the signup route and completed the five-question trial at 1440×900 and 390×844. The browser received five prompts/options without keys, scored one selected correct response, and fit the viewport. Network requests outside loopback were blocked during these checks. Selected authenticated checks passed. Full role journeys and authenticated mobile coverage remain open. |
| Hosting | Current Studio settings inspected read-only. IAM and named-database rule/index deployment must be verified before release. |
| Academic content | Templates and validation path available. Official reviewed textbook mappings, equivalent variants and questions are required. |

## Authenticated browser checks

Used the cutover application in an isolated local copy with Firebase Auth
and named Firestore emulator wiring. Seeded accounts and course records were
synthetic. The desktop browser registered a parent on `/signup`, opened
`/mock-test` with a seeded Standard 4 Marathi-medium profile and verified
paid entitlement, received sanitized questions, autosaved an answer, submitted
and showed the server result with reward exclusion. The result review
released the answer after submission. The first browser run timed out on
a heading locator even though the result rendered correctly. The corrected
text locator and answer review passed on retry.

Academic and finance accounts signed in on `/admin/login` and opened
`/admin/test-schedule/review-v2`. The academic account ran the performance
preview and the finance account ran the Monthly Topper preview. The IBA earnings page
rendered a commission preview with one synthetic completed enrollment. These
checks do not cover profile selection, full curriculum publication,
settlement and wallet UI, or the full IBA referral and commission workflow
in the browser. Financial writes were tested through the emulator suite.

## Deployment authorization checklist

- Confirm the signed-off Git revision and the intended production branch.
  Verify Git installation scope, Cloud Run identity and Cloud Build access
  to required Secret Manager references. Record the active rollback revision.
- Check build-time public Firebase configuration for the existing project
  and canonical `NEXT_PUBLIC_APP_URL`. Confirm runtime ADC project and bucket.
  Review `GEMINI_API_KEY` and any supported AI provider credential aliases
  for narrowly scoped access. Never include secret values in release notes.
- Verify applied named Firestore rules and composite indexes against
  `firebase.json`, `firestore.rules` and `firestore.indexes.json`. A
  console renderer failure prevented matching the applied index inventory
  during this review.
- Review the public historical leaderboard payload for student and parent
  identifiers before production acceptance. Authorization tests cover the
  private `testResults` and attempt collections.
- Rehearse restore and rollback on sanitized fixtures. Keep legacy
  collections and existing ledgers in the backup and approval inventory.
  Freeze payout controls before any launch or rollback. Set the scheduler
  audience and principal only after separate authorization and monitor the
  expiry queue in the approved environment.
- Approve authenticated role UAT, larger paid load and official academic
  content. Deployment, live migration, scheduler activation and financial
  enablement require explicit release authorization.
