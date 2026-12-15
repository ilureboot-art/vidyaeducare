# Academic Policy V12.2 and implementation evidence

Base main 45f39bd5b4cd3ad886b4a44c65ccc05c4feebd45. Deployment SHA unknown. Implementation is partial and held for review.

## Calendar

Use June through March IST for standards 4 through 10. The CSV files are date templates for 2026–27 and 2027–28. Apply mock dates per subject and QuizClash per standard. Ignore fifth Sundays. Each correct answer earns one mark. All other responses earn zero. Mock closing times require Admin selection with room for sequential subjects. Do not publish overlapping mandatory attempts. Each subject requires 500 unique annual questions across 20 sets. Retain excess as reserve.

See [the current release evidence](acceptance.md) for implementation, rollout and rollback status.

## Pre-deployment read-only command

Use a project-scoped read-only Application Default Credential, an authorized study-material bucket and an academic-only prefix. Keep output outside the repository in restricted storage. Set FIREBASE_STORAGE_BUCKET and ACADEMIC_STORAGE_PREFIX in the environment before running. Use the year that starts in June.

```sh
npm ci
npx --no-install tsc src/lib/academic-v122.ts --target es2020 --module commonjs --skipLibCheck --rootDir src/lib --outDir .academic-report
node scripts/academic-inventory.cjs 2026
```

The command checks the App Hosting traffic split and build, discovers academic collection names, builds a Firestore manifest and lists Storage metadata. It reads no object contents. Inspect failures separately. No output constitutes migration approval. The local attempt stopped at ADC token retrieval, before production data was returned.
