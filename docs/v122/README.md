# Academic Policy V12.2 and implementation evidence

Base main 45f39bd5b4cd3ad886b4a44c65ccc05c4feebd45. Deployment SHA unknown. Implementation is partial and held for review.

## Calendar

Use June through March IST for standards 4 through 10. The CSV files are date templates for 2026–27 and 2027–28. Apply mock dates per subject and QuizClash per standard. Ignore fifth Sundays. Each correct answer earns one mark. All other responses earn zero. Mock closing times require Admin selection with room for sequential subjects. Do not publish overlapping mandatory attempts. Each subject requires 500 unique annual questions across 20 sets. Retain excess as reserve.

## Inventory and migration

Academic Admins can download JSON from Bulk Schedule. The read-only transaction on vidyaeducaredatabase reads testSets, scheduledTests, quizClashTournaments and projections of testResults and leaderboard. Registry and manifest use document IDs. Proposed dates use chronological order within each IST month. No record is executable from this report. Verify student impact, attempt collections, aliases, prior allocations, exceptions, course equivalence and collisions before approval. Unknown legacy fields need mapping. Confirm actual deployed revision, database backup and tested restore before writes. Preserve all historical data, active sessions and liabilities.

## Curriculum and content

Use approved completed same-year mocks, all eligible subjects and all covered chapters. The mixed module serializes references with a revision for review. Supply separately verified, independent and bilingual questions. Publication, storage and student references are pending. The existing public/mcq_template.csv is the 12-column importer template. No authenticated source inventory, V5 checkpoint or allocation ledger was available. No batch started or imported. Resume outstanding work first. Verify 50 bilingual pairs per applicable chapter, 150 per session, with references, explanations, difficulty, semantic review and persistent question IDs before live mapping.

## Championship and financial regression

No approved formula, championship publication or annual reward configuration was supplied. The preview calculates only when passed explicit approved rules. No connection to payouts. Do not use preview flags as authorization. Approval records, audit revisions, idempotent allocation, full Admin controls and financial emulator acceptance remain pending. Existing Top-5, wallet, IBA and monthly policies unchanged.

## Acceptance and deployment

TypeScript check passed. Vitest 234 passed and 15 skipped using threads and an in-memory correction to the mixed-bank fixture included here. Coverage includes calendar, late entry, expiry, mock preservation, mixed sources, chapter labels, annual preview, role mapping, wallet reconciliation and IBA rules. Next compiled before the workspace became read-only. Full build and emulator acceptance remain open. The prior release workflow is branch-specific. No production acceptance, live inventory, dry run, student verification, migrations or deployment. No new live QuizClash admission or scheduled expiry worker. No verified rollback point. Release approval outstanding.

## Pre-deployment read-only command

Use a project-scoped read-only Application Default Credential, an authorized study-material bucket and an academic-only prefix. Keep output outside the repository in restricted storage. Set FIREBASE_STORAGE_BUCKET and ACADEMIC_STORAGE_PREFIX in the environment before running. Use the year that starts in June.

```sh
npm ci
npx --no-install tsc src/lib/academic-v122.ts --target es2020 --module commonjs --skipLibCheck --rootDir src/lib --outDir .academic-report
node scripts/academic-inventory.cjs 2026
```

The command checks the App Hosting traffic split and build, discovers academic collection names, builds a Firestore manifest and lists Storage metadata. It reads no object contents. Inspect failures separately. No output constitutes migration approval. The local attempt stopped at ADC token retrieval, before production data was returned.
