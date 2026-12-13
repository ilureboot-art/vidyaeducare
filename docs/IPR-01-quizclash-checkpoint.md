# Infrastructure acceptance V3 — 12 December 2026

Production remains on hold. Starting release 98695395c61980e65ae6307cb70d02e06c7af9f4. Reruns of 48985924167, 48985927669 and 48985924275 passed. Preflight 48985924219 job 150688382450 reported three blocking 403 responses despite its success conclusion. Verify secretmanager.versions.get on GEMINI_API_KEY, run.services.get on studio, and enable Cloud Scheduler in vidyaeducare. The new gate fails on unavailable evidence and invokes the provisioning script in check mode only. Inspect the latest release push preflight artifact before proceeding.

Configure repository variables QUIZCLASH_JOB_ACCOUNT and QUIZCLASH_SCHEDULER_SUBJECT for the dedicated authorized invoker. Verify its unique ID and exact audience against the runtime. Validate the worker in isolation before switching traffic. Require successful authenticated scheduler delivery before rules cutover. Never provision a duplicate job or assume a failed describe means absence.

Local typecheck and 263 default tests passed, including three mocked scheduler authorization tests. Chromium against a demo Auth and named Firestore emulator build passed admin mode change and individual grant, parent login, student selection, historical display, Top 5 notice, registration and second-family isolation. No live login or production writes. Older checkpoint follows.

# IPR-01 V12.1 continuation checkpoint — 12 December 2026

**Production held.** This section supersedes the prior checkpoint below. No merge, release of rules, Cloud Scheduler creation, production data access or monetary activation was performed. Existing draft PR 31 targets main. Review the newest push and pull request runs before proceeding. The preflight workflow collects diagnostics and can succeed while reporting blocking warnings.

## Verified increments

- Starting release 0f933a3a3f76146d7184008e7808da1c8cf653a1 and development eb1cd25b4255c494be911142eea0bcbd8b1d3d70. Production main 19847fea0b6522b93b3149b33d9057346148751f. Jobs for runs 48983651165, 48983655304, 48983651182 and 48983857361 succeeded.
- 92ea301dffb2abdc74d96585ac7982ce2039163a adds automatic expiry, revision publication and read-only historical results. b1803b1e28ab12ecc7331578320628be1e3b73cc adds Auth integration and infrastructure probes. Acceptance 48985212574 reported TS2339 in the emulator project guard. af763fa9efe833df902fe8a59725b8cfc2653306 uses the typed Admin app options.
- 1fbe9e15946e7bd13cd284c84655f9d2a3d23ce9 adds independent review of offline sponsor and carry evidence, seven-standard reconciliation and create-only cycle reports. Evidence hashes are unique. Reviewers must verify original documents, eligible net receipts, correct cycle and carry authority. No payment processor, deductions, redistribution, redeemable balance or wallet settlement is connected. A lock records an immutable report only. Unallocated amounts remain reserved.
- c60fa6871bcf4fa9f0cd093927c9dc271e1a3a7f adds a production-build HTTP smoke test and expanded rules coverage. Development sync 336b7284fd7b7bb5ce6f1af73a0f1f8067cb180f preserves development-only APIs.
- Release npm ci, typecheck, 260 default tests, 14 profile and financial emulator tests, one Wallet emulator test, one Auth plus named Firestore lifecycle test, production build (99 static pages) and built Next HTTP acceptance passed locally. All 16 opt-in tests ran separately. See .github/workflows/ipr-01-acceptance.yml for exact commands. Development typecheck and 489 default tests passed. No real account or production data was used for tests.

## Readiness blockers

Preflight 48985212592 verified the keyless identity, permission probes, main SHA, 100% traffic on build-2026-12-08-003, HTTP 200 homepage and named database/index metadata. Live rules export digest 50ca609734e5aff53f514f5457edaba863b472dd9202b7a60937d4678715235d still differs from candidate ac7e6d9ba6cb613407d754edfdc8920a9f27bd70107486a6e87da59e7e38bf8c. Live legacy results permit unrestricted access. Check the new artifact against this baseline.

The deployment identity received 403 for secretmanager.versions.get on GEMINI_API_KEY/latest and run.services.get on studio. Scheduler returned SERVICE_DISABLED. Obtain narrowly scoped metadata access or equivalent verified evidence and enable Cloud Scheduler in vidyaeducare. Verify the runtime service identity's secret binding and successful access without logging payloads. Validate cloudscheduler.jobs.get, job creation permission and iam.serviceAccounts.actAs for a dedicated invoker. No static service account keys. Confirm runtime flags and a fresh rules backup before rollout.

## Coordinated cutover and rollback

1. Stop scheduling legacy tournaments. Check existing competition windows and wait for active browser sessions to finish, including suspended clients. Legacy answers exist in browser memory and cannot be reconstructed or trusted by the server. Do not overwrite, migrate or promote those scores. Keep legacy history separate from verified results.
2. Stage the application first with no published V12 events. Verify the new selector, admin role records and owner-scoped historical reads. Old direct play URLs redirect to the selector. Route traffic to the compatible app and verify the active revision before replacing the rules. While draining, legacy writes remain untrusted. Keep this interval as short as possible.
3. Publish only the reviewed rules to vidyaeducaredatabase, verify the ruleset release, denial of legacy writes and unrelated reads, and compatibility of MockArena, profiles, Wallet and IBA. Never run an independent rules-only rollout against the old client. Verify the active backend and timestamped traffic evidence again.
4. Set ENABLE_QUIZCLASH_EXPIRY_SCHEDULER=1, QUIZCLASH_SCHEDULER_SUBJECT to the dedicated invocation service account's numeric unique ID and QUIZCLASH_SCHEDULER_AUDIENCE to https://studio--vidyaeducare.us-central1.hosted.app/api/internal/quizclash-expiry in the approved runtime configuration. Set QUIZCLASH_JOB_ACCOUNT to its email for provisioning. Run bash scripts/quizclash-scheduler.sh check and use create only for a confirmed missing job. Verify the first authorized run before scheduling V12 events. Audit quizClashExpiryRunsV12 for failed IDs and completedAtMs. A sweep checks 100 active attempts, advances a persistent cursor, retries failures on later passes and returns 503 on partial failure. The worker and manual submit use the same transaction and deadline. Check backlog at peak load.
5. Recheck private question publication, independent key approval, correction stage and reopened objections with approved material. A correction archives the original ranking and opens a new 24-hour window. The current design supports one approved key correction per event. Existing processing limits are 200 correction attempts, 500 ranking attempts and 500 contribution records per cycle. Do not publish beyond those limits.
6. If verification fails, pause new competitions and scheduler activity. Before the rules switch, return traffic to the captured healthy build if still valid. After the switch use a compatible server-scored build or keep QuizClash unavailable. Never restore public writes. Preserve all historical records and liabilities.

---

# IPR-01 QuizClash candidate

This supersedes earlier homepage-only scope notes. Draft PR 31 requires renewed acceptance. Production and monetary actions remain on hold.

Baseline main 19847fea0b6522b93b3149b33d9057346148751f, release 4083a94042f0c57a8d7ea8ec987b41ccd11668b1, development 1c7a36d6dead68aa1da0929ce139b9ba774585ee. Development and release differed by 173 and 51 commits respectively. No development branch merge. The release originally allowed client score creation, and legacy help advertised entry fees and a four-place split.

- c9aa6a113225aa351eb84339333a5ab009043767 imports selected academic engines and separates academic standings from prize eligibility. 61 focused tests passed.
- 661a9453be2fdc5f9a9a0a9732250f8fa27dc1a0 adds gated APIs and rules. Initial emulator run passed 13 profile and finance checks and one wallet test.
- ad41859e533ea644e95bbd1aa20389671f174288 adds role checks, replay tests, score and cycle previews and protects academic attributes. Server activation writes the protected entitlement. Registration and start recheck current access. Once started, policy changes and subscription expiry do not revoke an attempt. Ownership, archive, event, question revision and deadline checks remain. Late finalization scores only previously saved answers. No late saves.
- 19918ad58c63f3e383195697e3938655ad9dd66f connects the interfaces. Full baseline regression during integration passed 255 with 14 opt-in tests skipped. Run final CI against the candidate SHA.

## Release gates

Run npm ci, npm run typecheck, npm test, the two demo commands in .github/workflows/ipr-01-acceptance.yml and npm run build. Inspect push and PR runs. Confirm a recorded active Head Admin or Sub-admin exists before cutover. Check academic review, source revisions and equivalence with approved material. Test authenticated browser flows and historical reads. Admin filters paginate in memory and load all students, history shows latest 100. Current ranking evidence cap is 500 and corrected candidates stay staged. Unsubmitted active sessions block ranking pending finalization. Review cutover for legacy tournaments and stored marketing overrides. Do not publish artificial events.

Only the disabled zero-paise allocation snapshot is persisted, once per event. The admin cycle calculator is hypothetical. Seven equal standard shares with separate carry and retained remainder follow the development specification. No receipt collection, live sponsor reports, wallet credits, redistribution, IBA charges or liability migration. Do not infer authorization from an academic final result. No dedicated public QuizClash leaderboard, sponsor portal or cash notification pipeline on this baseline.

Before release, compare live named rules, indexes, identity, secrets and traffic with fresh read-only preflight evidence. Verify rollback build and retain existing liabilities. If a rollout fails, route traffic to the captured prior healthy build with QuizClash held. Keep server-only scoring rules and private keys protected. Do not restore browser score writes. There is no release-time data migration. Record rollout, rules release, active revision and smoke checks before declaring production acceptance.

## Candidate verification update

GitHub acceptance 48983112782 passed at ea50b8623d1de6c6546ae367daa59ff4eec21cbd. Local production build completed on that code. Subsequent 542b4aefcb3ff5173887fe9302f22c5a66818e95 supports the existing ordinal profile standards, checks protected parent status, applies recorded academic permissions and adds a demo-only concurrent finalization and historical preservation test. Local typecheck and 256 tests passed with 15 opt-in tests skipped. The new concurrent allocation emulator check passed separately. Recheck Actions at the latest SHA. The read-only preflight must be reviewed independently of acceptance, including its rules diff.
