# V12.2 implementation and release evidence

## Decision

Hold release. GitHub main was 45f39bd5b4cd3ad886b4a44c65ccc05c4feebd45. The development checkpoint at resumption was 710ff053beed09ae26bbe8ca66a537ac1916ee3e. Neither identifies the live build without App Hosting traffic verification. Main and production were left untouched.

## Inventory and migration

The authorized Google client could not find Application Default Credentials. No Storage listing, named database read, V5 checkpoint, production backup, active attempt ledger or actual production schedule was obtained. Unknown totals must not be treated as zero. The existing inventory command and Admin download are read-only. They now include protected competition results, potentially affected profile counts, simultaneous starts, exact stem repeats, invalid bilingual pairs and correctly placed Sunday reservations. Student counts estimate a cohort and cannot establish individual eligibility. Keep the actual manifest private once generated.

The calendar CSVs are templates. The Admin annual CSV requires 20 distinct sets in selection order, matching board, standard and subject, bilingual metadata, approved status, access category, 500 distinct question IDs and no matching normalized stems. It does not verify textbook truth, semantic uniqueness or the previously approved distribution. It does not publish or modify schedules. Legacy schedule operations still require a separate review for active attempts, prior results, closing windows and access policy.

## Content integration and mixed curriculum

No authenticated source material, outstanding chapter ledger or verified completed mocks were available. Zero real MCQs produced, imported or assigned. Synthetic fixtures are excluded. Test set chapter approval writes metadata and an audit record through a role-checked transaction. Deploy and test the matching rules before enabling this feature. Changing question bank content requires fresh review. Existing schedule copies require separate reconciliation.

The mixed Admin review expects a pre-approved DRAFT in quizClashTournaments with standard, year, subjectIds, dateTime, closesAt, duration in minutes, revision and optional allocation and chapterQuotas. It reads published completed scheduledTests with originalDate or dateTime, completedAt, subjectId, approval, revision and chapter snapshots. It reads verified independent bilingual candidates from quizClashQuestionBank. These are implementation contracts awaiting live schema reconciliation. Missing records must remain blocked. Freeze stores a private curriculumRevisions document, question mapping and audit entry. The student route projects references for a parent's own standard-matched child. No questions or keys are sent by that route.

New attempt admission defaults off. The session endpoint uses server deadlines, revisions and transactional finalization. Expired sessions finalize on access or through the privileged expiry endpoint in batches of 50. No automatic worker was activated. Publication, timed student play UI, live access verification, financial integration and reconciliation with historical 15-minute ranking limits remain outstanding. No existing competition was published, migrated or settled.

## Championship and finance

Admin proposals are isolated by academic starting year and standard. Explicit weights, participation, threshold, eligibility criteria, tie policy, champion rule and proposed reward are stored in immutable proposal documents with a separate audit entry. Non-empty reward proposals require finance permission. No annual formula or reward is active. Preview tests cover year, standard, duplicate results and unresolved single-winner ties. Approved result ingestion, approval workflow, publication, transaction deduplication and wallet integration remain outstanding.

## Acceptance

Latest focused Vitest run using in-memory branch sources, Node 24 and Vitest 2.1.9, passed 71 tests in seven suites.

| Suite | Passed |
| --- | ---: |
| V12.2 academic logic | 14 |
| Bulk schedule | 9 |
| QuizClash prize policy | 18 |
| QuizClash ranking | 13 |
| IBA Firestore rule checks | 11 |
| Wallet reconciliation | 3 |
| Prior assessment regression | 3 |

Earlier broad run in this workspace passed 202 tests with six skipped and 12 suites failing to load next/server. Local package files and .next were unreadable or corrupt. TypeScript reported invalid characters in lucide-react declarations. Workspace writes failed with EROFS. Syntax transpilation checks are limited and cannot certify type safety. No successful fresh full build, emulator suite, end-to-end Admin transaction, student smoke test, release approval, rollback rehearsal, production persistence or deployment evidence is available. The new branch-only workflow contains no deployment step. Verify a complete independent run before release.
