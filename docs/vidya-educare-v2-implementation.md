# Vidya Educare V2 implementation and release status

## Existing system and pending implementation

Baseline: ddd6318e18c5383187eb56905c4ab3e6789ed619. Next.js uses the named
Firestore database via the shared Firebase initialization. The code already
contains subscription and wallet flows, merchant payment decisions, referral
attribution, IBA administration, MockArena, QuizClash, AI tools and a V2 policy
module. Product prices and education commission policy are outside this change.

| Pull request | Review finding | Release gate |
| --- | --- | --- |
| #28 | Adds server scoring, QuizClash and private question-set rules. The proposed ranking record spreads the attempt output, including submitted answers. Restrict leaderboard fields, check every existing reader of testSets and testResults, and preserve legacy practice/catalog paths before changing client rules. | Server scoring cutover and emulator acceptance pending. |
| #29 | Builds on #28 and adds bilingual format repair and persistent AI quotas. Format repair cannot establish textbook accuracy or cross-medium equivalence. | Verify quotas against historical entitlement states and test repair preview before enabling writes. |
| #30 | Builds on #29. Includes transactional withdrawal cancellation and a UTR migration mode that bypasses the legacy duplicate scan after migration completion. | Verify legacy UTR completeness and conflict handling before switching duplicate checks. No production migration has been run. |

GitHub reports that all three PRs are open drafts. No PR was merged. PR #19 was excluded.

## Education-only cleanup

Removed legacy home promotions, navigation, feature-specific status output,
obsolete services and tests, IBA referral display and commission calculation,
and feature-specific rule exceptions. Live files, transactions and documents
were untouched. Reconcile any outstanding historic mixed payouts before a
production rollout.

## Architecture, schema and APIs

The new admin endpoints reuse Firebase Admin and the existing academic role
permission. The existing runtime does not yet consume the V2 collections.

| Collection | Key and supported access | Index |
| --- | --- | --- |
| academicAnnualPlansV2 | Deterministic SSC/year/standard/medium/parent-subject ID. Drafts contain 20 ordered slots with chapter IDs and UTC start times. | Document ID lookup |
| academicQuestionsV2 | Deterministic hash of medium, chapter ID and normalized question text. Drafts contain source, answer index, options, version and concept ID. | Document ID lookup |
| adminAuditLogs | Timestamped actor and action for atomic draft commits. | Existing indexes |

There are no new composite index requirements for the current write-only
workflows. Add reviewed indexes alongside future query endpoints. The branch
rules deny ordinary client access to the V2 data. Existing master admin read
override remains in force.

- POST /api/admin/schedule/annual-plan?preview=1 validates and previews without
  writes. POST without preview saves a draft atomically or returns 409 for an
  existing variant. Open **Annual Academic Plan** under the admin test schedule
  navigation.
- POST /api/admin/question-bank/import-v2?format=json or ?format=csv accepts
  1–100 rows. Preview is the default. Add commit=1 to create all drafts and
  the audit entry atomically. JSON uses an options array. CSV uses option1
  through option4. Both use a zero-based correctIndex.
- Source links are checked against Balbharati domains. That validates the
  submitted link's host, while a human must validate the textbook reference.
  The repository does not contain a verified curriculum dataset from this work.
  Official sources are https://ebooks.ebalbharati.in/ and
  https://learning.ebalbharati.in/.

## Policy, allocation, rewards and reporting

The draft calendar is June–March, two tests per parent subject each month,
with 900-second slots. The allocation module covers 10, 20, and 21–40
chapters. Unapproved chapter counts are refused at draft generation. The
manual allocation editor and review lifecycle remain pending. The draft
workflow accepts stable IDs supplied by the admin. The textbook hierarchy,
chapter-reference lookup, and the 25-question/500-unique-question
publication checks remain to be integrated.

The domain helper resolves language defaults and effective access versions
independently of June. Persisted policy overrides and enforcement in the
existing assessment start flow remain pending. Historical June behavior was
preserved in that existing flow. The pure reward functions apply the strict
greater-than-80% threshold, separate ranking eligibility, and aggregate
all eligible paid attempts for standard-wise topper review. Category prizes
remain 250/200/150/100/50 rupees and the monthly reward is 2,000 rupees.
The topper review retains ties and keeps automatic settlement disabled.
Connecting these functions to verified attempts, wallet settlement,
non-cash entitlements and performance reports is pending.

## Migration, security, deployment and rollback

1. Inventory live collection schemas using read-only, bounded metadata
   inspection. Avoid exporting student and payment payloads. The prior
   Console access audit established database visibility, not a full schema
   inventory.
2. Build a dry-run mapping with counts for ready, unmatched and conflicting
   documents. Preserve existing IDs, previous attempts, subscriptions and
   wallet balances. Require review before any live writes.
3. Complete the academic catalogue, versioned policy and publication
   workflow. Verify answer containment, immutable attempt snapshots,
   score integrity and reward idempotency against Firebase emulators.
4. In an approved release session, use the Studio backend Git settings to
   connect the GitHub account and existing repository. Review the selected
   rollout branch and automatic rollout settings with the owner before
   saving. The development branch is not approved as the production rollout
   branch.
5. Roll back a code regression by reverting the relevant commits. When a
   release introduces schema changes, first disable new writes, preserve
   append-only financial history and reconcile affected records. Avoid
   mass deletion. A production rollback plan needs the current deployed
   version and verified, compatible rules and schema.

## Release checklist and blockers

- [x] Remove verified legacy code and obsolete test suites.
- [x] Add annual schedule preview and draft creation.
- [x] Add CSV and JSON question import preview and draft creation.
- [ ] complete verified curriculum, question workflow and connect the saved student medium to test access.
- [ ] Connect policies, server scoring, expiry, individual reporting and rewards.
- [ ] Validate PR dependencies and complete emulator acceptance.
- [ ] Obtain release approval before connecting App Hosting or deploying.

The final report records testing results, commit references and push status.

## Verification of the development increment

- npm ci, npm run typecheck and npm run build passed. Next.js generated 84
  static pages and emitted dependency-tracing and Browserslist warnings.
- npm test passed 134 tests. The six opt-in tests were then run separately
  against local Firestore demo projects. All six passed, covering profile
  rules, activation and wallet reservations.
- Draft API tests use a mocked Firestore batch. Curriculum publication,
  end-to-end V2 assessment and settlement were not exercised.
- The SSC student profile stores medium as an optional field through the
  existing authenticated student action route. Legacy profiles and the
  existing CBSE and ICSE selection were preserved.
