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
