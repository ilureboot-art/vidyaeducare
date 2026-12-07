# Vidya Educare

Work on the existing Next.js 14 application. The development branch is
`feature/vidya-educare-v2-academic-policy`. Use TypeScript and Vitest. Before
shipping, run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
Run opt-in Firebase integration checks against a local demo emulator.

The Firebase project is `vidyaeducare`, the named database is
`vidyaeducaredatabase`, and the App Hosting backend is `studio`. Development
does not authorize deployments, linking a production rollout branch, or live
data mutations. Never run migration previews against production credentials
without reviewing their read-only behavior.

Keep answer keys, scores, eligibility and wallet settlements server-owned.
Preserve historical policy snapshots and shared financial records. Keep
curriculum content separate from software releases. Cite official Balbharati
sources and require academic review before publishing. Keep automatic monthly
cash settlement disabled until participation, comparability and ties are
approved.
