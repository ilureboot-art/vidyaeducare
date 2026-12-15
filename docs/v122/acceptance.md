# V12.2 release acceptance and reconciliation

[Release PR 36](https://github.com/ilureboot-art/vidyaeducare/pull/36) tracks the current candidate and its latest CI run. The release remains on hold. A successful test run does not authorize merging, activating new liabilities or migrating an unidentified database.

## Evidence by change

All counts below refer to synthetic demo projects unless explicitly stated. Production inventory remains unknown. No student data or production credentials are stored here.

| Change | Implementation | Acceptance and remaining work |
| --- | --- | --- |
| 01 Mixed subjects | 602bf44, c948036 | Server review checks approved completed source records, subject and chapter quotas, bilingual keys and duplicate IDs/text. The authenticated emulator freezes and publishes a two-subject competition. Independent academic review is still required for semantic equivalence. |
| 02 QuizClash | 33cd714, c948036 | Admin draft, publication and cancellation, student attempt UI, server deadline, single finalization, scheduled sweep handler. Emulator covers last entry, late rejection and repeat sweeps. Provision the actual scheduler and test its identity before opening admission. |
| 03 Chapter identification | a519c3c, 84ba6f7 | Admin review and audit, combined bilingual labels, student schedule and profile. Confirm official names and medium for each live set. |
| 04 References | 602bf44, c948036 | Frozen revision with original mock and set IDs, chapters and concepts. Authenticated owner reads references and another family is denied. No key is returned. |
| 05 Mock schedule | 5b23e9b, 84ba6f7 | IST calendar, overrides, close timestamp and sequential entry. Exercise actual browser timing and Firestore rules with the deployed configuration before opening sessions. |
| 06 Championship | e050e32, 0f373e2, 84ba6f7 | Reviewed evidence, approved rule revisions, publication after March, private results, approval and per-student reward claims. Emulator verifies certificate approval and duplicate rejection. Cash enablement and live financial acceptance remain outstanding. |
| 07 Reconciliation | 7151a4e, 84ba6f7 | Annual mock mapping checks 20 approved sets and 500 distinct bilingual pairs. Emulator preserves the pre-existing ID, applies 20 sessions and rejects replay. Existing QuizClash records require individual review and conversion to approved drafts. |
| 08 Production | 84ba6f7 and PR head | 12-column validation, 50-pair staging, independent bank review. The real V5 checkpoint, source inventory, outstanding chapter allocation and production persistence are unverified. No real questions generated or imported. |

## Reproducibility

An isolated checkout at 03911b2 resolved the prior dependency failures. The release workflow installs the lockfile, typechecks, runs Vitest, then exercises demo Firestore rules, IBA, wallet, authentication, production build and local smoke checks. [Run 49485346135](https://github.com/ilureboot-art/vidyaeducare/actions/runs/49485346135) passed for 84ba6f7. Check the PR for subsequent runs. The authenticated suite extends the existing emulator test with additional assertions.

## Production access and recovery

The [read-only identity check](https://github.com/ilureboot-art/vidyaeducare/actions/runs/49483022994) was rejected by the existing Workload Identity Federation attribute condition before reading project data. The workflow is now manual to avoid repeated failed exchanges. No provider or role settings changed. The aggregate probe does not replace a reviewed inventory. Use the existing read-only command in README.md on a trusted runner and store the raw manifest privately. Verify the project, database, active SHA, traffic split, PITR horizon, backup snapshot and a separate restore before a release. The application follows main, so even a merge is a deployment decision.

## Controls and rollback

- Keep ENABLE_V122_MIGRATION, ENABLE_V122_QUIZ_ADMISSION and ENABLE_V122_ANNUAL_CREDIT unset during inspection. They gate independent operations.
- Verify the deployed rules and exclusive scheduler caller. Set V122_SCHEDULER_EMAIL to a dedicated project service account. Run the reviewed scheduler script only after deployment and verify repeat sweeps and the overdue backlog. No job was provisioned here.
- Validate scope, student impact, history, active attempts, exceptions, medium, semantic review, migration digest and actual database restore before mapping. Mapping writes a future-date transaction and an audit record. Historical rows remain unchanged. Re-read affected records after application.
- On incident, close new admission and migration first. Preserve attempts, snapshots, audit records and reward claims. Restore the previously verified serving build and rules through the approved release process. Reconcile only affected records from the backup in an isolated database. Never reset the production database or replay wallet credits.
- No production cleanup, migration, ranking publication, reward allocation, merge or rollout has been performed. UI smoke checks cover response codes, not a full authenticated browser walkthrough.
