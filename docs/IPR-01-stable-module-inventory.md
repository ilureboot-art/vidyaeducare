# IPR-01 stable module inventory

Inspected candidate: `f050062dfb006d9d69de20e21f8c53d509c01ec9`.
Production comparison base: `19847fea0b6522b93b3149b33d9057346148751f`.
GitHub comparison: 15 ahead, 0 behind, 12 changed files. PR #31 remains draft.

## Scope
- Homepage academic copy: src/app/page.tsx.
- Financial holds: src/app/admin/leaderboard/page.tsx, src/app/quiz-bolt/page.tsx, src/app/quiz-bolt/play/page.tsx, src/app/quiz-clash/page.tsx, src/app/quiz-clash/results/page.tsx, src/lib/mock-test-rewards.ts.
- Candidate rules: firestore.rules.
- Acceptance: .github/workflows/ipr-01-acceptance.yml, src/lib/mock-test-reward-rules.test.ts, src/lib/mock-test-rewards.test.ts, src/lib/profile-rules.emulator.test.ts.

## Evidence and limitations
- Run 48742980822 succeeded on earlier SHA 8ceab37dfed0c61256415b37c450344c352c92e7, including emulator and build steps.
- Run 48743337565 for inspected candidate was in progress at inspection.
- Existing subscription referral and IBA mechanisms remain unchanged; do not confuse them with new academic rewards.
- No production data migration performed. Historical obligations remain subject to reconciliation.
- Firebase active build, named database rules parity, authorization, backup and rollback are unverified. App Hosting rollout alone does not publish Firestore rules.
- No production merge or rollout authorized by acceptance yet. Status PARTIAL.
